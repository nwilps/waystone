/**
 * `scripts/verify-updater-artifact.mjs`, which the release workflow runs on
 * each signed updater file before it can reach anyone (ADR-0034).
 *
 * A real Ed25519 key is made here, and signatures in minisign's format (both
 * the legacy "Ed" and the prehashed "ED") are signed with it, so the happy path
 * is truly checked: then every way a file, its signature or the key can be
 * wrong must be refused. The Mac app's check is given a stand-in for lipo.
 */
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { appConfig, BUNDLES, checkMacApp, locate, parsePublicKey, verifyArtifact, verifyMinisign, verifyTauriSignature } from "../../scripts/verify-updater-artifact.mjs";

type Key = { keyId: Buffer; privateKey: KeyObject; publicText: string };

/** A minisign key pair, the public half as the text of its file. */
function makeKey(): Key {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const keyId = randomBytes(8);
  const raw = Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url");
  const shown = Buffer.from(keyId).reverse().toString("hex").toUpperCase();
  const publicText = `untrusted comment: minisign public key: ${shown}\n${Buffer.concat([Buffer.from("Ed"), keyId, raw]).toString("base64")}\n`;
  return { keyId, privateKey, publicText };
}

/** A minisign signature file of `data`, as minisign (and so Tauri's signer) writes one. */
function signFile(data: Buffer, key: Key, { algorithm = "ED", keyId = key.keyId, comment = "timestamp:1798761600\tfile:Waystone.AppImage" }: { algorithm?: "Ed" | "ED"; keyId?: Buffer; comment?: string } = {}): string {
  const signed = algorithm === "ED" ? createHash("blake2b512").update(data).digest() : data;
  const signature = sign(null, signed, key.privateKey);
  const global = sign(null, Buffer.concat([signature, Buffer.from(comment)]), key.privateKey);
  return [
    "untrusted comment: signature from tauri secret key",
    Buffer.concat([Buffer.from(algorithm), keyId, signature]).toString("base64"),
    `trusted comment: ${comment}`,
    global.toString("base64"),
    "",
  ].join("\n");
}

const b64 = (text: string) => Buffer.from(text).toString("base64");
const ARTIFACT = Buffer.from("An invented updater file, standing in for an AppImage.\n".repeat(50));

describe("a minisign signature", () => {
  const key = makeKey();

  it("is accepted, prehashed or legacy, when it signs exactly these bytes with the trusted key", () => {
    expect(verifyMinisign(ARTIFACT, signFile(ARTIFACT, key), key.publicText)).toMatchObject({ algorithm: "ED", trustedComment: "timestamp:1798761600\tfile:Waystone.AppImage" });
    expect(verifyMinisign(ARTIFACT, signFile(ARTIFACT, key, { algorithm: "Ed" }), key.publicText)).toMatchObject({ algorithm: "Ed" });
    // As Tauri keeps them: the .sig file and the config's pubkey are each base64 of the file's text.
    expect(verifyTauriSignature(ARTIFACT, b64(signFile(ARTIFACT, key)), b64(key.publicText)).keyId).toBe(Buffer.from(key.keyId).reverse().toString("hex").toUpperCase());
  });

  it("is refused for a file changed by one bit after signing", () => {
    const sig = signFile(ARTIFACT, key);
    const tampered = Buffer.from(ARTIFACT);
    tampered[100]! ^= 1;
    expect(() => verifyMinisign(tampered, sig, key.publicText)).toThrow(/does not match the file/);
    expect(() => verifyMinisign(tampered, signFile(ARTIFACT, key, { algorithm: "Ed" }), key.publicText)).toThrow(/does not match the file/);
  });

  it("is refused when made with another key, even one claiming the trusted key's ID", () => {
    const other = makeKey();
    expect(() => verifyMinisign(ARTIFACT, signFile(ARTIFACT, other), key.publicText)).toThrow(/signed with key .* but the app trusts key/);
    expect(() => verifyMinisign(ARTIFACT, signFile(ARTIFACT, other, { keyId: key.keyId }), key.publicText)).toThrow(/does not match the file/);
  });

  it("is refused when its key ID is not the trusted key's, though the key itself signed it", () => {
    expect(() => verifyMinisign(ARTIFACT, signFile(ARTIFACT, key, { keyId: randomBytes(8) }), key.publicText)).toThrow(/signed with key/);
  });

  it("is refused when its trusted comment was changed after signing", () => {
    const sig = signFile(ARTIFACT, key).replace("file:Waystone.AppImage", "file:Other.AppImage");
    expect(() => verifyMinisign(ARTIFACT, sig, key.publicText)).toThrow(/trusted comment does not match/);
  });

  it("is refused when malformed, and an empty file is refused whatever its signature", () => {
    const good = signFile(ARTIFACT, key).split("\n");
    const malformed = [
      "",
      "not a signature",
      [good[0], "not base64!", ...good.slice(2)].join("\n"),
      [good[0], Buffer.concat([Buffer.from("ED"), key.keyId, randomBytes(10)]).toString("base64")].join("\n"),
      [good[0], Buffer.concat([Buffer.from("XX"), key.keyId, randomBytes(64)]).toString("base64")].join("\n"),
      [good[0], good[1], "a comment that is not trusted", good[3]].join("\n"),
      [good[0], good[1], good[2], randomBytes(10).toString("base64")].join("\n"),
    ];
    for (const sig of malformed) expect(() => verifyMinisign(ARTIFACT, sig, key.publicText), sig).toThrow();
    expect(() => verifyTauriSignature(ARTIFACT, signFile(ARTIFACT, key), b64(key.publicText))).toThrow(/\.sig file is not base64/);
    expect(() => verifyMinisign(Buffer.alloc(0), signFile(Buffer.alloc(0), key), key.publicText)).toThrow(/empty/);
  });

  it("is checked only against a well-formed Ed25519 public key", () => {
    expect(() => parsePublicKey("RWQ21Eu5Gq5on7nP")).toThrow(/not a minisign public key/);
    expect(() => parsePublicKey(`untrusted comment: minisign public key: 00\n${randomBytes(42).toString("base64")}\n`)).toThrow(/not an Ed25519 minisign key/);
  });
});

describe("the app's own updater key and version", () => {
  it("is the one baked into tauri.conf.json, with the same version in all three files", () => {
    const { version, pubkey } = appConfig();
    expect(version).toMatch(/^\d+\.\d+\.\d+/);
    expect(parsePublicKey(Buffer.from(pubkey, "base64").toString("utf8")).keyId).toHaveLength(8);
  });
});

describe("an updater file in a release", () => {
  const made: string[] = [];
  afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  /** A scratch repository holding the three version files and the bundle folders, signed by `key`. */
  function repo(key: Key, version = "0.4.2"): string {
    const root = mkdtempSync(join(tmpdir(), "waystone-verify-test-"));
    made.push(root);
    mkdirSync(join(root, "src-tauri"));
    writeFileSync(join(root, "src-tauri/tauri.conf.json"), JSON.stringify({ version, plugins: { updater: { pubkey: b64(key.publicText) } } }));
    writeFileSync(join(root, "package.json"), JSON.stringify({ version }));
    writeFileSync(join(root, "src-tauri/Cargo.toml"), `[package]\nname = "waystone"\nversion = "${version}"\n\n[dependencies]\nversion = "9.9.9"\n`);
    return root;
  }

  function put(root: string, platform: keyof typeof BUNDLES, name: string, key: Key, bytes = ARTIFACT): string {
    const folder = join(root, BUNDLES[platform].folder);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, name), bytes);
    writeFileSync(join(folder, `${name}.sig`), b64(signFile(bytes, key)));
    return join(folder, name);
  }

  it("is found in its system's bundle folder, and passes when signed with the app's key", () => {
    const key = makeKey();
    const root = repo(key);
    const appImage = put(root, "linux", "Waystone_0.4.2_amd64.AppImage", key);
    const setup = put(root, "windows", "Waystone_0.4.2_x64-setup.exe", key);
    expect(locate("linux", root)).toBe(appImage);
    expect(locate("windows", root)).toBe(setup);
    expect(verifyArtifact(appImage, root)).toMatchObject({ name: "Waystone_0.4.2_amd64.AppImage", version: "0.4.2" });
    expect(verifyArtifact(setup, root).algorithm).toBe("ED");
  });

  it("fails when there is none, or more than one, to check", () => {
    const key = makeKey();
    const root = repo(key);
    expect(() => locate("macos", root)).toThrow(/found 0/);
    put(root, "linux", "Waystone_0.4.1_amd64.AppImage", key);
    put(root, "linux", "Waystone_0.4.2_amd64.AppImage", key);
    expect(() => locate("linux", root)).toThrow(/found 2/);
  });

  it("fails without its .sig, when empty, when left from another version, or signed by another key", () => {
    const key = makeKey();
    const root = repo(key);
    const unsigned = put(root, "linux", "Waystone_0.4.2_amd64.AppImage", key);
    rmSync(`${unsigned}.sig`);
    expect(() => verifyArtifact(unsigned, root)).toThrow(/has no .*\.sig/);
    expect(() => verifyArtifact(put(root, "windows", "Waystone_0.4.2_x64-setup.exe", key, Buffer.alloc(0)), root)).toThrow(/empty/);
    expect(() => verifyArtifact(put(root, "windows", "Waystone_0.4.1_x64-setup.exe", key), root)).toThrow(/not named for version 0\.4\.2/);
    expect(() => verifyArtifact(put(root, "linux", "Waystone_0.4.2_amd64.AppImage", makeKey()), root)).toThrow(/but the app trusts key/);
  });

  it("fails when package.json or Cargo.toml says another version than tauri.conf.json", () => {
    const key = makeKey();
    const root = repo(key);
    writeFileSync(join(root, "package.json"), JSON.stringify({ version: "0.4.1" }));
    expect(() => appConfig(root)).toThrow(/package\.json says version 0\.4\.1/);
    writeFileSync(join(root, "package.json"), JSON.stringify({ version: "0.4.2" }));
    writeFileSync(join(root, "src-tauri/Cargo.toml"), `[package]\nname = "waystone"\nversion = "0.4.0"\n`);
    expect(() => appConfig(root)).toThrow(/Cargo\.toml says version 0\.4\.0/);
  });
});

describe("the Mac app inside its updater file", () => {
  const made: string[] = [];
  afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  function app(version: string, executable = "waystone"): string {
    const root = mkdtempSync(join(tmpdir(), "waystone-mac-test-"));
    made.push(root);
    const at = join(root, "Waystone.app");
    mkdirSync(join(at, "Contents/MacOS"), { recursive: true });
    writeFileSync(
      join(at, "Contents/Info.plist"),
      `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>CFBundleExecutable</key>\n\t<string>${executable}</string>\n\t<key>CFBundleShortVersionString</key>\n\t<string>${version}</string>\n</dict>\n</plist>\n`,
    );
    writeFileSync(join(at, "Contents/MacOS/waystone"), "an invented program");
    return at;
  }

  it("passes when it is this version and one program for Apple Silicon and Intel", () => {
    const seen: string[] = [];
    checkMacApp(app("0.4.2"), "0.4.2", (program) => (seen.push(program), ["x86_64", "arm64"]));
    expect(seen).toHaveLength(1);
    expect(seen[0]!.replaceAll("\\", "/")).toMatch(/Waystone\.app\/Contents\/MacOS\/waystone$/);
  });

  it("fails when it says another version, has no program, or is built for one kind of Mac", () => {
    const universal = () => ["x86_64", "arm64"];
    expect(() => checkMacApp(app("0.4.1"), "0.4.2", universal)).toThrow(/says version 0\.4\.1/);
    expect(() => checkMacApp(app("0.4.2", "elsewhere"), "0.4.2", universal)).toThrow(/no program/);
    expect(() => checkMacApp(app("0.4.2"), "0.4.2", () => ["arm64"])).toThrow(/not x86_64/);
    const bare = app("0.4.2");
    rmSync(join(bare, "Contents/Info.plist"));
    expect(() => checkMacApp(bare, "0.4.2", universal)).toThrow(/no Contents\/Info\.plist/);
  });
});
