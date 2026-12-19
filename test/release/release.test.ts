/**
 * What a build for real use is (ADR-0034): what the release workflow builds,
 * what it may publish, and what a fresh install of it holds.
 *
 * - The webview as `tauri build` builds it (Vite's production build) has none
 *   of the dev tools that edit words, run scratch copies or draw the flow map;
 *   the few dev modules still bundled draw nothing outside dev mode, which
 *   `dev-menu.test.ts` and `preview.test.ts` check.
 * - The shell's dev commands refuse unless built in debug: `cargo test`
 *   checks `allowed_when` (dev.rs), and this checks `enabled` is built on it.
 * - A fresh install's database holds nothing but its device ID: `cargo test`
 *   (database.rs) and `test/db/migrations.test.ts`.
 * - The release workflow builds all three systems, publishes only from a tag
 *   with both signing secrets, and proves the builds without them.
 * - Where the data lives depends on the app's identifier: it never changes.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BUNDLES } from "../../scripts/verify-updater-artifact.mjs";

const read = (path: string): string => readFileSync(path, "utf8");
const conf = JSON.parse(read("src-tauri/tauri.conf.json"));
const workflow = read(".github/workflows/release.yml");

describe("the webview of a build for real use", () => {
  let out: string;
  let bundled: string[];
  let code: string;

  beforeAll(async () => {
    out = mkdtempSync(join(tmpdir(), "waystone-release-"));
    // `tauri build` runs `npm run build`: `vite build`, in its own process. Not
    // Vite's `build()` in here, where NODE_ENV is "test" and would make a dev build.
    const { NODE_ENV: _, ...env } = process.env;
    const built = spawnSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", out, "--emptyOutDir", "--logLevel", "error"], { env, encoding: "utf8" });
    expect(built.status, built.stderr).toBe(0);
    const assets = join(out, "assets");
    const maps = readdirSync(assets).filter((f) => f.endsWith(".js.map"));
    bundled = maps.flatMap((m) => JSON.parse(read(join(assets, m))).sources as string[]).map((s) => s.replaceAll("\\", "/"));
    code = readdirSync(assets)
      .filter((f) => f.endsWith(".js"))
      .map((f) => read(join(assets, f)))
      .join("\n");
  }, 60_000);
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it("is built from the app's own code", () => {
    expect(bundled.some((s) => s.endsWith("app/src/main.ts"))).toBe(true);
    expect(bundled.some((s) => s.endsWith("app/src/logic/updates.ts"))).toBe(true);
  });

  it("holds none of the dev tools that change words, data or the flow", () => {
    const dev = bundled.filter((s) => s.includes("app/src/dev/")).map((s) => s.slice(s.indexOf("app/src/dev/") + "app/src/dev/".length));
    for (const tool of ["edit-words.ts", "wording.ts", "marks.ts", "sources.ts", "cheat-sheet.ts", "flow-map.ts", "flow-screen.ts", "scratch.ts", "locations.ts"]) {
      expect(dev, tool).not.toContain(tool);
    }
    // What is left draws nothing unless the shell says dev mode is on, or a day is previewed.
    expect(dev.every((file) => ["dev-menu.ts", "preview.ts", "window-size.ts", "changes.ts", "types.ts"].includes(file)), dev.join(", ")).toBe(true);
  });

  it("has `import.meta.env.DEV` false everywhere, so the dev branches are gone", () => {
    expect(code).not.toMatch(/import\.meta\.env/);
    expect(code).not.toMatch(/edit-words/);
  });
});

describe("the shell of a build for real use", () => {
  const dev = read("src-tauri/src/dev.rs");

  it("turns dev mode on only in a debug build", () => {
    expect(dev).toMatch(/pub fn enabled\(\) -> bool \{\s*allowed_when\(cfg!\(debug_assertions\),/);
    // Every dev command but the status check refuses when it is off.
    const commands = [...dev.matchAll(/#\[tauri::command[^\]]*\]\s*pub (?:async )?fn (dev_\w+)\([^{]*\{([\s\S]*?)\n\}/g)];
    expect(commands.length).toBeGreaterThan(4);
    expect(dev).toMatch(/fn locked<T>\([^)]*\)[^{]*\{\s*require\(enabled\(\)\)\?;/);
    for (const name of ["dev_read_content", "dev_write_content"]) {
      expect(read("src-tauri/src/dev_wording.rs"), name).toMatch(new RegExp(`pub fn ${name}\\([^{]*\\{\\s*dev::require\\(dev::enabled\\(\\)\\)\\?;`));
    }
    for (const [, name, body] of commands) {
      if (name === "dev_status") continue;
      // Directly, or through `locked`, which requires it before anything else.
      expect(body, name).toMatch(/require\(enabled\(\)\)|^\s*locked\(&db,/);
    }
  });

  it("keeps its data under its identifier, and carries it over from the one before", () => {
    // The data folder is named for the identifier (docs/RELEASING.md, "Where your data lives"):
    // it changed once (ADR-0038), and the shell moves the old folder's data across on first launch.
    expect(conf.identifier).toBe("com.waystone.app");
    const lib = read("src-tauri/src/lib.rs");
    expect(lib).toMatch(/app\.path\(\)\.app_local_data_dir\(\)\?;/);
    expect(lib).toMatch(/database::carry_over\(&parent\.join\(database::OLD_FOLDER\), &folder\)/);
    expect(read("src-tauri/src/database.rs")).toMatch(/pub const OLD_FOLDER: &str = "com\.nwilps\.waystone";/);
  });

  it("checks for updates at this repository's latest release, signed with Waystone's own key", () => {
    expect(conf.plugins.updater.endpoints).toEqual(["https://github.com/nwilps/waystone/releases/latest/download/latest.json"]);
    const key = Buffer.from(conf.plugins.updater.pubkey, "base64").toString("utf8");
    expect(key).toMatch(/^untrusted comment: minisign public key: [0-9A-F]+\n[A-Za-z0-9+/=]+\n?$/);
    // Not Write-ist's: each app has its own key.
    expect(read("src-tauri/tauri.conf.json")).not.toMatch(/write-ist/);
  });

  it("makes the updater's files only for a release, which signs them", () => {
    expect(conf.bundle.createUpdaterArtifacts).toBeUndefined();
    expect(JSON.parse(read("src-tauri/tauri.release.conf.json"))).toEqual({ bundle: { createUpdaterArtifacts: true } });
    expect(JSON.parse(read("src-tauri/tauri.proof.conf.json"))).toEqual({ bundle: { createUpdaterArtifacts: false } });
  });
});

describe("the release workflow", () => {
  /** The value of `key:` on the line that has it, in the matrix entry that names `artifact`. */
  const entry = (artifact: string): string => {
    const at = workflow.indexOf(`artifact: ${artifact}`);
    expect(at, artifact).toBeGreaterThan(0);
    const start = workflow.lastIndexOf("- platform:", at);
    const end = workflow.indexOf("- platform:", at);
    return workflow.slice(start, end < 0 ? workflow.indexOf("runs-on:", at) : end);
  };

  it("builds Windows' installer, one Mac app for Apple Silicon and Intel, and the AppImage", () => {
    expect(entry("waystone-windows")).toMatch(/platform: windows-latest[\s\S]*--bundles nsis/);
    expect(entry("waystone-macos-universal")).toMatch(/platform: macos-latest[\s\S]*--target universal-apple-darwin[\s\S]*--bundles app,dmg/);
    expect(workflow).toMatch(/targets: \$\{\{ runner\.os == 'macOS' && 'aarch64-apple-darwin, x86_64-apple-darwin'/);
    expect(entry("waystone-linux-appimage")).toMatch(/platform: ubuntu-24\.04[\s\S]*--bundles appimage --config src-tauri\/tauri\.appimage\.conf\.json/);
  });

  it("builds the AppImage as build-linux.sh does: prepare, Waystone's own tools folder, then the check", () => {
    expect(JSON.parse(read("src-tauri/tauri.appimage.conf.json"))).toEqual({ bundle: { useLocalToolsDir: true } });
    expect(read("scripts/build-linux.sh")).toMatch(/useLocalToolsDir":true/);
    const prepare = workflow.indexOf("scripts/appimage-wayland.sh prepare");
    const build = workflow.indexOf("uses: tauri-apps/tauri-action");
    const check = workflow.indexOf('scripts/appimage-wayland.sh check "${built[0]}"');
    expect(prepare).toBeGreaterThan(0);
    expect(prepare).toBeLessThan(build);
    expect(build).toBeLessThan(check);
    expect(workflow).toMatch(/dconf-gsettings-backend/);
  });

  it("publishes only a draft, only from a v* tag, and stops loudly on a tag without both secrets", () => {
    expect(workflow).toMatch(/push:\s*\n\s*tags: \["v\*"\]/);
    expect(workflow).toMatch(/tagName: \$\{\{ github\.event_name == 'push' && github\.ref_name \|\| '' \}\}/);
    expect(workflow).toMatch(/releaseDraft: true/);
    expect(workflow).not.toMatch(/releaseDraft: false/);
    for (const secret of ["TAURI_SIGNING_PRIVATE_KEY", "TAURI_SIGNING_PRIVATE_KEY_PASSWORD"]) {
      expect(workflow).toMatch(new RegExp(`if \\[ -z "\\$${secret}" \\]; then missing\\+=\\(${secret}\\)`));
    }
    expect(workflow).toMatch(/if \[ "\$GITHUB_EVENT_NAME" = "push" \]; then[\s\S]*?::error::The secret \$name is missing[\s\S]*?exit 1/);
    expect(workflow).toMatch(/::error::The tag \$\{GITHUB_REF_NAME\} does not match the app's version/);
  });

  it("proves the builds on a pull request without the secrets, keeping the apps as named artifacts", () => {
    expect(workflow).toMatch(/pull_request:\s*\n\s*paths:/);
    expect(workflow).toMatch(/needs\.preflight\.outputs\.signed == 'true' && 'src-tauri\/tauri\.release\.conf\.json' \|\| 'src-tauri\/tauri\.proof\.conf\.json'/);
    expect(workflow).toMatch(/name: Keep the proof build's app\s*\n\s*if: github\.event_name != 'push'/);
    expect(workflow).toMatch(/name: \$\{\{ matrix\.artifact \}\}/);
    expect(entry("waystone-windows")).toMatch(/files: src-tauri\/target\/release\/bundle\/nsis\/\*-setup\.exe/);
    expect(entry("waystone-macos-universal")).toMatch(/files: src-tauri\/target\/universal-apple-darwin\/release\/bundle\/dmg\/\*\.dmg/);
    expect(entry("waystone-linux-appimage")).toMatch(/files: src-tauri\/target\/release\/bundle\/appimage\/\*\.AppImage/);
  });

  it("checks each signed updater file against the app's key right after building, on all three systems", () => {
    const build = workflow.indexOf("uses: tauri-apps/tauri-action");
    const verify = workflow.indexOf("node scripts/verify-updater-artifact.mjs");
    expect(verify).toBeGreaterThan(build);
    // The very next step, for every platform in the matrix, and only when there are updater files.
    expect(workflow.slice(build, verify).match(/^\s*- (name|uses):/gm)).toHaveLength(1);
    expect(workflow.slice(verify - 300, verify)).toMatch(/if: needs\.preflight\.outputs\.signed == 'true'\s*\n\s*shell: bash\s*\n\s*run: $/);
    expect(workflow.slice(verify)).toMatch(/^node scripts\/verify-updater-artifact\.mjs "\$RUNNER_OS"/);
    // RUNNER_OS is Linux, Windows or macOS: the script knows each one's bundle folder.
    expect(Object.keys(BUNDLES).sort()).toEqual(["Linux", "Windows", "macOS"].map((os) => os.toLowerCase()).sort());
  });

  it("writes latest.json for the updater, the Windows entry pointing at the installer", () => {
    expect(workflow).toMatch(/includeUpdaterJson: true/);
    expect(workflow).toMatch(/updaterJsonPreferNsis: true/);
  });
});
