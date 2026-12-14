/**
 * `scripts/appimage-wayland.sh`, for the Tauri CLI 2.13: the wrapper it puts
 * on the bundler's appimage plugin, and the check of the AppImage built.
 *
 * - The 2.13 GTK hook no longer forces `GDK_BACKEND=x11`: the check makes sure
 *   that on a Wayland display GTK is left to take Wayland, and that a
 *   GDK_BACKEND set before launch is kept.
 * - The 2.13 hook points GIO_MODULE_DIR at the AppImage's own GIO modules,
 *   dconf's settings backend among them (how GTK reads the desktop's text
 *   size): the check makes sure it is there, and where the hook points.
 * - The appimage plugin, which packs the AppDir, is wrapped so that the AppDir's
 *   libwayland-* are gone before it is packed (and so before it is signed).
 *
 * Nothing here needs the network: the real plugin is a stand-in, and so is the
 * AppImage. The tools folder is Waystone's own (`useLocalToolsDir`), never the
 * `~/.cache/tauri` Write-ist's tools are in.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(import.meta.dirname, "../../scripts/appimage-wayland.sh");
const BUILD = join(import.meta.dirname, "../../scripts/build-linux.sh");
const linux = process.platform === "linux";
const ARCH = linux ? execFileSync("uname", ["-m"]).toString().trim() : "";
const hasCargo = linux && spawnSync("cargo", ["--version"]).status === 0;

/** The AppRun hook the 2.13 GTK plugin writes, for a GTK 3 app built on Ubuntu. */
const HOOK = `#! /usr/bin/env bash

COLOR_SCHEME="$(dbus-send --session --dest=org.freedesktop.portal.Desktop --type=method_call --print-reply --reply-timeout=1000 /org/freedesktop/portal/desktop org.freedesktop.portal.Settings.Read 'string:org.freedesktop.appearance' 'string:color-scheme' 2> /dev/null | tail -n1 | cut -b35- | cut -d' ' -f2 || printf '')"
if [ -z "$COLOR_SCHEME" ]; then
    COLOR_SCHEME="$(gsettings get org.gnome.desktop.interface color-scheme 2> /dev/null || printf '')"
fi
case "$COLOR_SCHEME" in
    "1"|"'prefer-dark'")  GTK_THEME_VARIANT="dark";;
    "2"|"'prefer-light'") GTK_THEME_VARIANT="light";;
    *)                    GTK_THEME_VARIANT="light";;
esac
APPIMAGE_GTK_THEME="\${APPIMAGE_GTK_THEME:-"Adwaita:$GTK_THEME_VARIANT"}" # Allow user to override theme (discouraged)

export APPDIR="\${APPDIR:-"$(dirname "$(realpath "$0")")"}" # Workaround to run extracted AppImage
export GTK_DATA_PREFIX="$APPDIR"
export GTK_THEME="$APPIMAGE_GTK_THEME" # Custom themes are broken
# export GDK_BACKEND=x11 # Monitor this closely. AppImage used to crash on Wayland!
export XDG_DATA_DIRS="$APPDIR/usr/share:/usr/share:$XDG_DATA_DIRS" # g_get_system_data_dirs() from GLib
export GSETTINGS_SCHEMA_DIR="$APPDIR//usr/share/glib-2.0/schemas"
export GI_TYPELIB_PATH="$APPDIR//usr/lib/girepository-1.0"
export GIO_MODULE_DIR="$APPDIR//usr/lib/gio/modules"
export GTK_EXE_PREFIX="$APPDIR//usr"
export GTK_PATH="$APPDIR//usr/lib/gtk-3.0"
`;

const GIO_CACHE = "libdconfsettings.so: gsettings-backend\nlibgiognutls.so: gio-tls-backend\n";

/** The real appimage plugin, as far as the wrapper can tell: it says what it was asked, and what the AppDir held. */
const PACKER = `#!/usr/bin/env bash
echo "packed $* extract=\${APPIMAGE_EXTRACT_AND_RUN:-}"
for a in "$@"; do [ -d "$a/usr/lib" ] && ls "$a/usr/lib"; done
exit 0
`;

let temp: string[] = [];
afterEach(() => {
  for (const t of temp) rmSync(t, { recursive: true, force: true });
  temp = [];
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "waystone-appimage-"));
  temp.push(dir);
  return dir;
}

function executable(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  chmodSync(path, 0o755);
}

/** Every file under `dir`, by path, with its text. */
function snapshot(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) files[join(entry.parentPath, entry.name).slice(dir.length)] = readFileSync(join(entry.parentPath, entry.name), "utf8");
  }
  return files;
}

/** A stand-in Tauri CLI that says it is `version`. */
function cli(version: string): string {
  const path = join(tempDir(), "tauri");
  executable(path, `#!/usr/bin/env bash\necho "tauri-cli ${version}"\n`);
  return path;
}

const packerIn = (tools: string) => join(tools, `linuxdeploy-plugin-appimage-${ARCH}`, "linuxdeploy-plugin-appimage.AppImage");
const realIn = (tools: string) => join(tools, "waystone", "linuxdeploy-plugin-appimage.AppImage");

/** A tools folder as the 2.13 bundler leaves it: the appimage plugin cached, unwrapped. */
function bundlerTools(name = "tools"): { tools: string; env: NodeJS.ProcessEnv } {
  const tools = join(tempDir(), name);
  executable(packerIn(tools), PACKER);
  return { tools, env: { ...process.env, WAYSTONE_TAURI_TOOLS: tools, TAURI_CLI: cli("2.13.0") } };
}

function prepare(env: NodeJS.ProcessEnv) {
  return spawnSync("bash", [SCRIPT, "prepare"], { env });
}

/** The wrapper as linuxdeploy runs it: a copy, in bundle/appimage/tools/ beside linuxdeploy. */
function runCopyOfWrapper(tools: string, args: string[]): string {
  const copy = join(tempDir(), "bundle", "appimage", "tools", "linuxdeploy-plugin-appimage.AppImage");
  mkdirSync(dirname(copy), { recursive: true });
  cpSync(packerIn(tools), copy);
  chmodSync(copy, 0o755);
  return execFileSync(copy, args, { env: { PATH: process.env.PATH ?? "" } }).toString();
}

function appdirWith(libs: string[]): string {
  const appdir = tempDir();
  for (const lib of libs) {
    mkdirSync(dirname(join(appdir, "usr", "lib", lib)), { recursive: true });
    writeFileSync(join(appdir, "usr", "lib", lib), "");
  }
  return appdir;
}

describe.skipIf(!linux)("the appimage plugin, wrapped", () => {
  it("is wrapped where the 2.13 bundler takes it from, the real one kept beside the tools", () => {
    const { tools, env } = bundlerTools();
    const run = prepare(env);
    expect(run.stderr.toString()).not.toContain("::error::");
    expect(run.status).toBe(0);
    expect(readFileSync(realIn(tools), "utf8")).toBe(PACKER);
    expect(readFileSync(packerIn(tools), "utf8")).toContain("# Waystone: no libwayland in the AppImage");
    // linuxdeploy takes any linuxdeploy-plugin-appimage* beside the wrapper for the plugin: the real one is elsewhere.
    expect(readdirSync(dirname(packerIn(tools)))).toEqual(["linuxdeploy-plugin-appimage.AppImage"]);
  });

  it("takes libwayland-* out of the AppDir, run from the copy the bundler makes, before the real plugin packs it", () => {
    const { tools, env } = bundlerTools();
    prepare(env);
    const appdir = appdirWith(["libwayland-client.so.0", "libwayland-cursor.so.0", "libwayland-egl.so.1", "libwayland-server.so.0.22.0", "libgtk-3.so.0", "gtk-3.0/3.0.0/immodules/im-wayland.so"]);
    const out = runCopyOfWrapper(tools, ["--appdir", appdir]);
    expect(readdirSync(join(appdir, "usr", "lib")).sort()).toEqual(["gtk-3.0", "libgtk-3.so.0"]);
    expect(existsSync(join(appdir, "usr", "lib", "gtk-3.0", "3.0.0", "immodules", "im-wayland.so"))).toBe(true);
    // The real plugin was asked the same, could run as an AppImage without FUSE, and saw no libwayland.
    expect(out).toContain(`packed --appdir ${appdir} extract=1\ngtk-3.0\nlibgtk-3.so.0`);
    expect(out).not.toMatch(/^libwayland/m);
  });

  it("passes anything else to the real plugin untouched", () => {
    const { tools, env } = bundlerTools();
    prepare(env);
    expect(runCopyOfWrapper(tools, ["--plugin-type"])).toBe("packed --plugin-type extract=1\n");
    const appdir = appdirWith(["libwayland-egl.so.1"]);
    expect(runCopyOfWrapper(tools, [`--appdir=${appdir}`])).toContain(`packed --appdir=${appdir}`);
    expect(readdirSync(join(appdir, "usr", "lib"))).toEqual([]);
  });

  it("finds the real plugin from a tools folder whose path has a space in it", () => {
    const { tools, env } = bundlerTools("the tools");
    prepare(env);
    const appdir = appdirWith(["libwayland-client.so.0"]);
    expect(runCopyOfWrapper(tools, ["--appdir", appdir])).toContain("packed --appdir");
    expect(readdirSync(join(appdir, "usr", "lib"))).toEqual([]);
  });

  it("changes nothing the second time", () => {
    const { tools, env } = bundlerTools();
    prepare(env);
    const once = snapshot(tools);
    const again = prepare(env);
    expect(again.status).toBe(0);
    expect(again.stdout.toString()).toContain("already leaves libwayland out");
    expect(snapshot(tools)).toEqual(once);
  });

  it("wraps a plugin the bundler downloaded again, and keeps it as the real one", () => {
    const { tools, env } = bundlerTools();
    prepare(env);
    const fresh = PACKER.replace("packed", "packed-fresh");
    executable(packerIn(tools), fresh);
    expect(prepare(env).status).toBe(0);
    expect(readFileSync(realIn(tools), "utf8")).toBe(fresh);
    expect(readFileSync(packerIn(tools), "utf8")).toContain("# Waystone: no libwayland in the AppImage");
  });

  it("fails, and says so, when the wrapper cannot find the real plugin", () => {
    const { tools, env } = bundlerTools();
    prepare(env);
    rmSync(realIn(tools));
    const copy = join(tempDir(), "linuxdeploy-plugin-appimage.AppImage");
    cpSync(packerIn(tools), copy);
    const run = spawnSync(copy, ["--plugin-type"]);
    expect(run.status).toBe(1);
    expect(run.stderr.toString()).toContain(realIn(tools));
  });

  it("fails before the build, changing nothing, on a Tauri CLI other than 2.13", () => {
    for (const version of ["2.11.5", "2.14.0", "3.0.0"]) {
      const { tools, env } = bundlerTools();
      const before = snapshot(tools);
      const run = prepare({ ...env, TAURI_CLI: cli(version) });
      expect(run.status).toBe(1);
      expect(run.stderr.toString()).toContain(`The Tauri CLI is ${version}`);
      expect(snapshot(tools)).toEqual(before);
    }
  });

  it.skipIf(!hasCargo)("is in Waystone's tools folder by default, Cargo's target/.tauri, leaving the shared ~/.cache/tauri alone", () => {
    const target = tempDir();
    const cache = tempDir();
    // Write-ist's tools, as its own prepare leaves them for the 2.11 bundler.
    executable(join(cache, "tauri", "linuxdeploy-plugin-appimage.AppImage"), "#!/usr/bin/env bash\n# Write-ist: no libwayland in the AppImage.\n");
    executable(join(cache, "tauri", "write-ist", "linuxdeploy-plugin-appimage.AppImage"), PACKER);
    writeFileSync(join(cache, "tauri", "linuxdeploy-plugin-gtk.sh"), "# Write-ist: native Wayland when there is a Wayland display\n");
    const before = snapshot(cache);
    const tools = join(target, ".tauri");
    executable(packerIn(tools), PACKER);
    const env: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: target, XDG_CACHE_HOME: cache, TAURI_CLI: cli("2.13.0") };
    delete env.WAYSTONE_TAURI_TOOLS;
    const run = prepare(env);
    expect(run.stderr.toString()).not.toContain("::error::");
    expect(run.status).toBe(0);
    expect(readFileSync(packerIn(tools), "utf8")).toContain("# Waystone: no libwayland in the AppImage");
    expect(snapshot(cache)).toEqual(before);
  });
});

describe.skipIf(!linux)("the build", () => {
  it("prepares, builds with Waystone's own tools folder, and checks", () => {
    const build = readFileSync(BUILD, "utf8");
    const steps = ["scripts/appimage-wayland.sh prepare", `tauri build --config '{"bundle":{"useLocalToolsDir":true}}'`, "scripts/appimage-wayland.sh check"];
    const at = steps.map((step) => build.indexOf(step));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe.skipIf(!linux)("the check of the AppImage built", () => {
  type Tree = { hook?: string; libs?: string[]; modules?: Record<string, string> };

  /** A stand-in AppImage: `--appimage-extract` writes the tree into squashfs-root. */
  function appimageWith({ hook = HOOK, libs = ["libgtk-3.so.0"], modules = { "libdconfsettings.so": "", "libgiognutls.so": "", "giomodule.cache": GIO_CACHE } }: Tree): string {
    const dir = tempDir();
    const tree = join(dir, "tree");
    mkdirSync(join(tree, "apprun-hooks"), { recursive: true });
    mkdirSync(join(tree, "usr", "lib", "gio", "modules"), { recursive: true });
    writeFileSync(join(tree, "apprun-hooks", "linuxdeploy-plugin-gtk.sh"), hook);
    for (const lib of libs) {
      mkdirSync(dirname(join(tree, "usr", "lib", lib)), { recursive: true });
      writeFileSync(join(tree, "usr", "lib", lib), "");
    }
    for (const [name, text] of Object.entries(modules)) writeFileSync(join(tree, "usr", "lib", "gio", "modules", name), text);
    const appimage = join(dir, "Waystone.AppImage");
    executable(appimage, `#!/usr/bin/env bash\n[ "$1" = --appimage-extract ] && cp -r '${tree}' squashfs-root\n`);
    return appimage;
  }

  const check = (tree: Tree) => spawnSync("bash", [SCRIPT, "check", appimageWith(tree)]);

  function fails(tree: Tree, saying: string): void {
    const run = check(tree);
    expect(run.status).toBe(1);
    expect(run.stderr.toString()).toContain(saying);
  }

  it("passes an AppImage built by 2.13 with the wrapped plugin", () => {
    const run = check({ libs: ["libgtk-3.so.0", "gtk-3.0/3.0.0/immodules/im-wayland.so"] });
    expect(run.stderr.toString()).not.toContain("::error::");
    expect(run.status).toBe(0);
    const out = run.stdout.toString();
    expect(out).toContain("left to GTK");
    expect(out).toContain("usr/lib/gio/modules");
    expect(out).toContain("no libwayland bundled");
  });

  it("fails one that still bundles libwayland", () => {
    fails({ libs: ["libgtk-3.so.0", "libwayland-client.so.0", "libwayland-egl.so.1"] }, "still bundles usr/lib/libwayland-client.so.0 usr/lib/libwayland-egl.so.1");
  });

  it("fails one whose hook forces X11", () => {
    fails({ hook: HOOK.replace("# export GDK_BACKEND=x11", "export GDK_BACKEND=x11") }, "sets GDK_BACKEND to 'x11' on a Wayland display");
  });

  it("passes a hook that chooses Wayland on a Wayland display and keeps a GDK_BACKEND set before launch", () => {
    const choosing = 'if [ -z "${GDK_BACKEND:-}" ]; then if [ -n "${WAYLAND_DISPLAY:-}" ]; then export GDK_BACKEND=wayland,x11; else export GDK_BACKEND=x11; fi; fi';
    const run = check({ hook: HOOK.replace("# export GDK_BACKEND=x11", choosing) });
    expect(run.stderr.toString()).not.toContain("::error::");
    expect(run.status).toBe(0);
  });

  it("fails one whose hook overrides a GDK_BACKEND set before launch", () => {
    fails({ hook: HOOK.replace("# export GDK_BACKEND=x11", "export GDK_BACKEND=wayland") }, "changes a GDK_BACKEND set before launch");
  });

  it("fails one without dconf's settings backend", () => {
    fails({ modules: { "libgiognutls.so": "", "giomodule.cache": "libgiognutls.so: gio-tls-backend\n" } }, "no dconf settings backend");
  });

  it("fails one whose module cache does not list the backend, since GIO would not load it", () => {
    fails({ modules: { "libdconfsettings.so": "", "giomodule.cache": "libgiognutls.so: gio-tls-backend\n" } }, "no dconf settings backend");
  });

  it("fails one whose hook points GIO away from the AppImage's modules", () => {
    fails({ hook: HOOK.replace('export GIO_MODULE_DIR="$APPDIR//usr/lib/gio/modules"', 'export GIO_MODULE_DIR="/usr/lib/gio/modules"') }, "no dconf settings backend");
  });

  it("passes one whose hook reaches the backend through GIO_EXTRA_MODULES instead", () => {
    const hook = HOOK.replace('export GIO_MODULE_DIR="$APPDIR//usr/lib/gio/modules"', 'export GIO_EXTRA_MODULES="$APPDIR/usr/lib/gio/modules:/usr/lib/gio/modules"');
    const run = check({ hook });
    expect(run.stderr.toString()).not.toContain("::error::");
    expect(run.status).toBe(0);
  });

  it("fails one whose hook leaves the system's schemas out of XDG_DATA_DIRS", () => {
    fails({ hook: HOOK.replace('$APPDIR/usr/share:/usr/share:$XDG_DATA_DIRS', "$APPDIR/usr/share") }, "without /usr/share");
  });
});
