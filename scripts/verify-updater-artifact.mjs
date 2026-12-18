#!/usr/bin/env node
// @ts-check
// Checks an updater file the release built, before it can reach anyone
// (ADR-0034, docs/RELEASING.md): its .sig is a real minisign signature of
// exactly these bytes, made with the key whose public half is baked into the
// app (tauri.conf.json, plugins.updater.pubkey), so the in-app updater will
// accept it. For the Mac app, also that it is the version being released and
// runs on Apple Silicon and Intel alike.
//
//   node scripts/verify-updater-artifact.mjs linux|windows|macos
//   node scripts/verify-updater-artifact.mjs <file>        (its .sig beside it)
//
// The first finds the one updater file in that system's bundle folder. Only
// Node's own modules, so it runs before `npm ci` as well as after.
//
// The formats, as minisign writes them and the updater reads them:
// - A public key file: an untrusted comment line, then base64 of "Ed", the
//   8-byte key ID and the 32-byte Ed25519 key. Tauri's config holds the whole
//   file's text in base64.
// - A signature file: an untrusted comment line; base64 of the algorithm
//   ("Ed": Ed25519 of the file itself; "ED": of its BLAKE2b-512 hash), the key
//   ID and the 64-byte signature; then the trusted comment line and base64 of
//   its signature: Ed25519 of the file's signature followed by the comment.
//   Tauri's .sig file holds the whole file's text in base64.

import { spawnSync } from "node:child_process";
import { createHash, createPublicKey, verify } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const UNTRUSTED = "untrusted comment:";
const TRUSTED = "trusted comment: ";

/** Where each system's updater file is built (the release workflow's matrix). */
export const BUNDLES = {
  linux: { folder: "src-tauri/target/release/bundle/appimage", ending: ".AppImage" },
  windows: { folder: "src-tauri/target/release/bundle/nsis", ending: "-setup.exe" },
  macos: { folder: "src-tauri/target/universal-apple-darwin/release/bundle/macos", ending: ".app.tar.gz" },
};

/** A key ID as minisign prints it: the 8 bytes as one little-endian number, in hex. */
const keyIdText = (/** @type {Buffer} */ id) => Buffer.from(id).reverse().toString("hex").toUpperCase();

/** @param {string} text @param {string} what */
function base64(text, what) {
  const trimmed = text.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) throw new Error(`${what} is not base64.`);
  return Buffer.from(trimmed, "base64");
}

/**
 * A minisign public key, from the text of its file.
 * @param {string} text
 * @returns {{ keyId: Buffer, key: import("node:crypto").KeyObject }}
 */
export function parsePublicKey(text) {
  const lines = text.split(/\r?\n/);
  if (!lines[0]?.startsWith(UNTRUSTED) || !lines[1]) throw new Error("The updater's public key is not a minisign public key.");
  const bytes = base64(lines[1], "The updater's public key");
  if (bytes.length !== 42 || bytes.subarray(0, 2).toString("latin1") !== "Ed") throw new Error("The updater's public key is not an Ed25519 minisign key.");
  const x = bytes.subarray(10).toString("base64url");
  return { keyId: bytes.subarray(2, 10), key: createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x }, format: "jwk" }) };
}

/**
 * A minisign signature, from the text of its file.
 * @param {string} text
 * @returns {{ algorithm: "Ed" | "ED", keyId: Buffer, signature: Buffer, trustedComment?: string, globalSignature?: Buffer }}
 */
export function parseSignature(text) {
  const lines = text.split(/\r?\n/);
  if (!lines[0]?.startsWith(UNTRUSTED) || !lines[1]) throw new Error("The signature is not a minisign signature.");
  const bytes = base64(lines[1], "The signature");
  const algorithm = bytes.subarray(0, 2).toString("latin1");
  if (bytes.length !== 74 || (algorithm !== "Ed" && algorithm !== "ED")) throw new Error("The signature is not an Ed25519 minisign signature.");
  const parsed = { algorithm: /** @type {"Ed" | "ED"} */ (algorithm), keyId: bytes.subarray(2, 10), signature: bytes.subarray(10) };
  if (!lines[2]) return parsed;
  if (!lines[2].startsWith(TRUSTED) || !lines[3]) throw new Error("The signature's trusted comment is not as minisign writes it.");
  const globalSignature = base64(lines[3], "The trusted comment's signature");
  if (globalSignature.length !== 64) throw new Error("The trusted comment's signature is the wrong length.");
  return { ...parsed, trustedComment: lines[2].slice(TRUSTED.length), globalSignature };
}

/**
 * Checks `signatureText` (a minisign signature file) against `artifact` and
 * `publicKeyText` (a minisign public key file). Throws a plain sentence on
 * any mismatch.
 * @param {Buffer} artifact
 * @param {string} signatureText
 * @param {string} publicKeyText
 */
export function verifyMinisign(artifact, signatureText, publicKeyText) {
  if (artifact.length === 0) throw new Error("The updater file is empty.");
  const key = parsePublicKey(publicKeyText);
  const sig = parseSignature(signatureText);
  if (!sig.keyId.equals(key.keyId)) {
    throw new Error(`The file was signed with key ${keyIdText(sig.keyId)}, but the app trusts key ${keyIdText(key.keyId)}.`);
  }
  const signed = sig.algorithm === "ED" ? createHash("blake2b512").update(artifact).digest() : artifact;
  if (!verify(null, signed, key.key, sig.signature)) throw new Error("The signature does not match the file: it was changed after signing, or signed with another key.");
  if (sig.globalSignature && !verify(null, Buffer.concat([sig.signature, Buffer.from(sig.trustedComment ?? "", "utf8")]), key.key, sig.globalSignature)) {
    throw new Error("The signature's trusted comment does not match its signature.");
  }
  return { algorithm: sig.algorithm, keyId: keyIdText(key.keyId), trustedComment: sig.trustedComment };
}

/**
 * Checks a Tauri .sig file's contents (base64 of a minisign signature file)
 * against `artifact` and the config's pubkey (base64 of a public key file).
 * @param {Buffer} artifact
 * @param {string} sigFile
 * @param {string} pubkey
 */
export function verifyTauriSignature(artifact, sigFile, pubkey) {
  return verifyMinisign(artifact, base64(sigFile, "The .sig file").toString("utf8"), base64(pubkey, "The updater's public key").toString("utf8"));
}

/** The app's version and updater key, checked against the other places the version is kept. */
export function appConfig(root = ROOT) {
  const conf = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8"));
  const version = conf.version;
  const pubkey = conf.plugins?.updater?.pubkey;
  if (typeof version !== "string" || !version) throw new Error("src-tauri/tauri.conf.json has no version.");
  if (typeof pubkey !== "string" || !pubkey) throw new Error("src-tauri/tauri.conf.json has no plugins.updater.pubkey.");
  const npm = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  const cargo = /^\[package\][^[]*?^version\s*=\s*"([^"]+)"/m.exec(readFileSync(join(root, "src-tauri/Cargo.toml"), "utf8"))?.[1];
  for (const [file, other] of [["package.json", npm], ["src-tauri/Cargo.toml", cargo]]) {
    if (other !== version) throw new Error(`${file} says version ${other}, but src-tauri/tauri.conf.json says ${version}. Set all three; see docs/RELEASING.md, step 2.`);
  }
  return { version, pubkey };
}

/**
 * The one updater file in `platform`'s bundle folder.
 * @param {keyof typeof BUNDLES} platform
 */
export function locate(platform, root = ROOT) {
  const { folder, ending } = BUNDLES[platform];
  const found = existsSync(join(root, folder)) ? readdirSync(join(root, folder)).filter((name) => name.endsWith(ending)) : [];
  if (found.length !== 1) throw new Error(`Expected one ${ending} in ${folder}, found ${found.length}${found.length ? `: ${found.join(", ")}` : ""}.`);
  return join(root, folder, /** @type {string} */ (found[0]));
}

/**
 * A plist's string value for `key`, from the XML Tauri writes.
 * @param {string} plist @param {string} key
 */
export function plistString(plist, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`<key>${escaped}</key>\\s*<string>([^<]*)</string>`).exec(plist)?.[1];
}

/**
 * Checks an unpacked Mac app: its Info.plist says `version`, and its program
 * is built for both Apple Silicon and Intel. `archsOf` gives a program's
 * architectures (lipo, on a Mac).
 * @param {string} app the Waystone.app folder
 * @param {string} version
 * @param {(program: string) => string[]} archsOf
 */
export function checkMacApp(app, version, archsOf) {
  const plistPath = join(app, "Contents/Info.plist");
  if (!existsSync(plistPath)) throw new Error(`${basename(app)} has no Contents/Info.plist.`);
  const plist = readFileSync(plistPath, "utf8");
  const shown = plistString(plist, "CFBundleShortVersionString");
  if (shown !== version) throw new Error(`${basename(app)} says version ${shown}, but src-tauri/tauri.conf.json says ${version}.`);
  const name = plistString(plist, "CFBundleExecutable");
  const program = name ? join(app, "Contents/MacOS", name) : "";
  if (!name || !existsSync(program)) throw new Error(`${basename(app)} has no program in Contents/MacOS for its CFBundleExecutable (${name}).`);
  const archs = archsOf(program);
  const missing = ["arm64", "x86_64"].filter((arch) => !archs.includes(arch));
  if (missing.length) throw new Error(`${basename(app)} is built for ${archs.join(" and ") || "nothing"}, not ${missing.join(" or ")}: it is not one app for Apple Silicon and Intel.`);
}

/** @param {string} program */
function lipoArchs(program) {
  const run = spawnSync("lipo", ["-archs", program], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`lipo couldn't read ${basename(program)}: ${(run.stderr || run.error?.message || "").trim()}`);
  return run.stdout.trim().split(/\s+/);
}

/**
 * Unpacks a Mac updater file and checks the app inside.
 * @param {string} archive @param {string} version
 */
function checkMacArchive(archive, version, archsOf = lipoArchs) {
  const into = mkdtempSync(join(tmpdir(), "waystone-verify-"));
  try {
    const untar = spawnSync("tar", ["-xzf", archive, "-C", into], { encoding: "utf8" });
    if (untar.status !== 0) throw new Error(`${basename(archive)} couldn't be unpacked: ${(untar.stderr || untar.error?.message || "").trim()}`);
    const apps = readdirSync(into).filter((name) => name.endsWith(".app"));
    if (apps.length !== 1) throw new Error(`${basename(archive)} holds ${apps.length} apps, not one.`);
    checkMacApp(join(into, /** @type {string} */ (apps[0])), version, archsOf);
  } finally {
    rmSync(into, { recursive: true, force: true });
  }
}

/**
 * Every check for one updater file. Returns what was found, to print.
 * @param {string} artifact
 */
export function verifyArtifact(artifact, root = ROOT) {
  const { version, pubkey } = appConfig(root);
  const name = basename(artifact);
  if (!existsSync(artifact)) throw new Error(`${artifact} is not there.`);
  if (!existsSync(`${artifact}.sig`)) throw new Error(`${name} has no ${name}.sig beside it.`);
  if (statSync(artifact).size === 0) throw new Error(`${name} is empty.`);
  // Windows' and Linux's files are named for the version; an old one left in the folder is not this release.
  if (!name.endsWith(".app.tar.gz") && !name.includes(`_${version}_`)) throw new Error(`${name} is not named for version ${version}.`);
  const result = verifyTauriSignature(readFileSync(artifact), readFileSync(`${artifact}.sig`, "utf8"), pubkey);
  if (name.endsWith(".app.tar.gz")) checkMacArchive(artifact, version);
  return { name, version, ...result };
}

if (import.meta.main) {
  try {
    const arg = process.argv[2];
    if (!arg) throw new Error("Say which file to check, or linux, windows or macos.");
    const platform = arg.toLowerCase();
    const artifact = platform in BUNDLES ? locate(/** @type {keyof typeof BUNDLES} */ (platform)) : arg;
    const found = verifyArtifact(artifact);
    const kind = found.algorithm === "ED" ? "prehashed" : "legacy";
    console.log(`${found.name}: signed by key ${found.keyId} (${kind}), the key the app trusts; version ${found.version}.`);
    if (found.trustedComment) console.log(`Trusted comment: ${found.trustedComment}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(process.env.GITHUB_ACTIONS ? `::error::${message}` : message);
    process.exit(1);
  }
}
