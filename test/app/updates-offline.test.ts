/**
 * Waystone never contacts the update server unless someone clicks Settings ▸
 * Updates' check button (ADR-0034), as Write-ist's `updates-offline.test.ts`.
 *
 * A source scan, because "the launch goes nowhere" cannot be seen from inside
 * a running test. What a click does is `updates.test.ts`, with a fake
 * updater; the state the commands move is tested in Rust (`updates.rs`).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(path, "utf8");

/** Code, without its comments. */
const code = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/[^"\n]*$/gm, "");

function sources(directory: string, ending: string): readonly string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sources(path, ending);
    return path.endsWith(ending) ? [path] : [];
  });
}

describe("the shell checks for updates only when asked", () => {
  const lib = code(read("src-tauri/src/lib.rs"));
  const updates = code(read("src-tauri/src/updates.rs"));

  it("starts nothing to do with updates at launch: `setup` never mentions them", () => {
    const setup = /\.setup\(\|app\| \{([\s\S]*?)\n {8}\}\)/.exec(lib);
    expect(setup, "the setup hook").not.toBeNull();
    expect(setup![1]).not.toMatch(/updat/i);
  });

  it("reaches the network only from the commands a click calls", () => {
    // `.check()` and `.download(` are the plugin's only calls that go online; `.install(` runs what was fetched.
    const online = [...updates.matchAll(/pub async fn (\w+)[\s\S]*?(?=\n(?:pub |#\[|\/\/\/)|$)/g)]
      .filter((m) => /\.check\(\)|\.download\(/.test(m[0]))
      .map((m) => m[1]);
    expect(online.sort()).toEqual(["update_check", "update_download"]);
  });

  it("installs only after the backup, inside `install_after_backup`", () => {
    const install = /pub async fn update_install[\s\S]*?\n\}/.exec(updates)![0];
    expect(install).toMatch(/install_after_backup\(/);
    expect(install).toMatch(/backup::before_install\(/);
    // The plugin's install is only ever called as the second half of the rule.
    expect(updates.match(/update\.install\(/g)).toHaveLength(1);
    const rule = install.slice(install.indexOf("install_after_backup("));
    expect(rule.indexOf("before_install(")).toBeLessThan(rule.indexOf("update.install("));
  });

  it("gives the webview none of the updater plugin's own permissions", () => {
    for (const file of readdirSync("src-tauri/capabilities")) {
      expect(read(join("src-tauri/capabilities", file))).not.toMatch(/updater:/);
    }
  });
});

describe("the page checks for updates only when asked", () => {
  const files = sources("app/src", ".ts");

  it("calls the update commands only from Settings' Updates section and the data client", () => {
    const calling = files
      .filter((path) => /\b(updateCheck|updateDownload|updateInstall|createUpdates)\b|"update_(check|download|install)"/.test(code(read(path))))
      .map((path) => relative("app/src", path).replaceAll("\\", "/"))
      .sort();
    expect(calling).toEqual(["data/client.ts", "logic/updates.ts", "screens/settings.ts"]);
  });

  it("makes the store in Settings only, where the check is a click", () => {
    const settings = code(read("app/src/screens/settings.ts"));
    expect(settings).toMatch(/button\([^;]*\(\) => void updates\.check\(\)/);
    expect(code(read("app/src/main.ts"))).not.toMatch(/updat/i);
    expect(code(read("app/src/screens/dashboard.ts"))).not.toMatch(/updat/i);
  });
});
