import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { EDIT_WORDS_ID, SHORTCUT } from "../../../app/src/dev/edit-words.ts";

/*
 * DEV-TOOLS (ADR-0029): a build for real use has no way to Edit words or the
 * wording editor, nor to Preview a date (ADR-0031) or see the window's size (ADR-0015). The webview is built exactly as `tauri build` builds it
 * (`npm run build`, tauri.conf.json's beforeBuildCommand), and its files are
 * searched for the tools' own code. The same build in development mode is
 * searched too, so the search is shown to find them when they are there.
 *
 * The shell's half, refusing to read or write content outside a debug build
 * started with `npm run app:dev`, is tested by `cargo test` (dev_wording.rs).
 */

/** Strings only the wording tools contain: Edit words' bar, its words, its shortcut and the key it listens for, the editor's search. */
const TOOLS = [EDIT_WORDS_ID, "Edit words is on.", SHORTCUT, "KeyE", "listenForShortcut", "dev-wording-search", "Search every word"];

/**
 * Preview a date's control and note (ADR-0031), by the class names only their code writes, and the
 * keys its code reads, quoted as code quotes them: the content files, bundled whole, hold the keys
 * only as `[key]` lines.
 */
const PREVIEW = [/["']preview-section["']/, /preview-note["']/, /["']dev\.preview-(show|label|note|back|not-kept)["']/];

/** The window's size (ADR-0015), by the class names and keys only its code writes. */
const WINDOW = [/["']window-section["']/, /["']dev-unit-probe["']/, /["']dev\.window(-size|-ratio|-unit)?["']/];

const scratch = mkdtempSync(join(tmpdir(), "waystone-build-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/** The built page's scripts, as one text. */
function build(mode: "production" | "development"): string {
  const out = join(scratch, mode);
  // As a shell starts it: no test runner's settings. A development build is asked for the way Vite documents it.
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== "NODE_ENV" && !key.startsWith("VITEST") && key !== "TEST")), ...(mode === "development" ? { NODE_ENV: "development" } : {}) };
  execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--mode", mode, "--outDir", out, "--emptyOutDir", "--logLevel", "error"], { env, stdio: "pipe" });
  const scripts: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name));
      else if (/\.(js|html)$/.test(entry.name)) scripts.push(`// ${entry.name}\n${readFileSync(join(dir, entry.name), "utf8")}`);
    }
  };
  walk(out);
  return scripts.join("\n");
}

describe("a build for real use", () => {
  it("contains the app, and none of Edit words, the wording editor or Preview a date", () => {
    const real = build("production");
    expect(real).toContain("renderDashboard");
    expect(real).not.toMatch(/\/\/ (edit-words|wording-screen)-/);
    for (const tool of TOOLS) expect(real, tool).not.toContain(tool);
    for (const code of PREVIEW) expect(real).not.toMatch(code);
    for (const code of WINDOW) expect(real).not.toMatch(code);
    // The hooks the tools would set are left in place but can never be switched on: their check is compiled to false.
    expect(real).not.toMatch(/import\.meta\.env\.DEV/);
    expect(real).not.toMatch(/import\.meta\.hot/);
  }, 120_000);

  it("is searched by a test that would find them: a development build has them", () => {
    const dev = build("development");
    expect(dev).toMatch(/\/\/ edit-words-/);
    for (const tool of TOOLS) expect(dev, tool).toContain(tool);
    for (const code of PREVIEW) expect(dev).toMatch(code);
    for (const code of WINDOW) expect(dev).toMatch(code);
  }, 120_000);
});
