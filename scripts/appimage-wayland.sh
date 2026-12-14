#!/usr/bin/env bash
# The Linux AppImage on Wayland and on newer systems (docs/BUILDING.md, "The
# AppImage on Wayland"), for the Tauri CLI 2.13. What Write-ist #196 fixed in the
# 2.11 bundler's tools, and how each stands with 2.13:
#
# - Forced onto X11: the 2.13 GTK plugin's AppRun hook no longer says
#   `export GDK_BACKEND=x11` (the line is commented out), so GTK chooses Wayland
#   when there is a Wayland display. Nothing to change; the check makes sure.
# - The desktop's settings (its text scaling factor above all): the 2.13 hook
#   points GIO_MODULE_DIR at the AppImage's own GIO modules, and the plugin copies
#   the build machine's modules there, dconf's settings backend
#   (libdconfsettings.so) among them. Nothing to change; the check makes sure the
#   backend is in the AppImage and in the folder the hook names.
# - The AppImage carried its own libwayland-*, older than the newer systems' Mesa,
#   which then stopped at launch ("Could not create surfaceless EGL display:
#   EGL_BAD_ALLOC"). Still so with 2.13. The appimage plugin, which packs the
#   AppDir, is wrapped so that they are taken out of the AppDir just before it is
#   packed: before the bundler signs the AppImage, so the signature is of what ships.
#
# The 2.13 bundler takes the appimage plugin from its tools folder,
# `<tools>/linuxdeploy-plugin-appimage-<arch>/linuxdeploy-plugin-appimage.AppImage`,
# downloads it only when it is not there, and copies it into
# `bundle/appimage/tools/` beside linuxdeploy, which runs it from there. So the
# wrapper goes in the tools folder, and calls the real plugin by its absolute path.
#
# The tools folder is Waystone's own: `build-linux.sh` builds with
# `bundle.useLocalToolsDir`, which puts it in `src-tauri/target/.tauri/`, not the
# `~/.cache/tauri` every Tauri app on the machine shares. Write-ist's tools, and
# Write-ist's own copy of this script, which changes the 2.11 tools there, are
# never touched, and nothing Write-ist does there reaches Waystone's build.
#
#   scripts/appimage-wayland.sh prepare            before `tauri build`
#   scripts/appimage-wayland.sh check APPIMAGE     after: the AppImage has all three
#
# Each fails, with a plain message, rather than let an AppImage go out without
# them. `prepare` fails on a Tauri CLI other than 2.13, whose bundler may keep its
# tools elsewhere; `check` fails whatever the bundler did.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# The CLI whose bundler's layout this script follows.
TAURI_CLI="${TAURI_CLI:-$ROOT/node_modules/.bin/tauri}"
EXPECTED_CLI="2.13"
LINUXDEPLOY_RS="https://github.com/tauri-apps/tauri/blob/%40tauri-apps%2Fcli-v2.13.0/crates/tauri-bundler/src/bundle/linux/appimage/linuxdeploy.rs"
ARCH="$(uname -m)"
PACKER_URL="https://github.com/linuxdeploy/linuxdeploy-plugin-appimage/releases/download/continuous/linuxdeploy-plugin-appimage-$ARCH.AppImage"
PACKER_MARK="# Waystone: no libwayland in the AppImage"

fail() {
    echo "::error::$*" >&2
    exit 1
}

# The bundler's tools folder with `useLocalToolsDir`: `.tauri` in Cargo's target
# folder, as `cargo metadata` gives it (CARGO_TARGET_DIR and the like included).
# WAYSTONE_TAURI_TOOLS puts it elsewhere, for the tests.
tools_dir() {
    if [ -n "${WAYSTONE_TAURI_TOOLS:-}" ]; then
        printf '%s' "$WAYSTONE_TAURI_TOOLS"
        return
    fi
    local target
    target="$(cargo metadata --format-version 1 --no-deps --manifest-path "$ROOT/src-tauri/Cargo.toml" \
        | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0, "utf8")).target_directory)')" \
        || fail "cargo metadata did not say where src-tauri builds to."
    printf '%s/.tauri' "$target"
}

# The appimage plugin, wrapped: the AppDir's libwayland-* go, then the real
# plugin packs it. Asked anything else (--plugin-type, say), it is the real one.
# REAL is filled in with the real plugin's absolute path, since the bundler runs
# a copy of the wrapper from bundle/appimage/tools/.
read -r -d '' WRAPPER <<'WRAP' || true
#!/usr/bin/env bash
# Waystone: no libwayland in the AppImage. See scripts/appimage-wayland.sh.
set -euo pipefail
real=REAL
[ -x "$real" ] || { echo "Waystone: the real appimage plugin is missing from $real. Run scripts/appimage-wayland.sh prepare again." >&2; exit 1; }
appdir=""
args=("$@")
while [ "$#" -gt 0 ]; do
    case "$1" in
        --appdir) appdir="${2:-}"; shift 2 || shift ;;
        --appdir=*) appdir="${1#--appdir=}"; shift ;;
        *) shift ;;
    esac
done
if [ -n "$appdir" ] && [ -d "$appdir/usr/lib" ]; then
    find "$appdir/usr/lib" -name 'libwayland-*.so*' -print -delete | sed 's/^/Waystone: not bundling /'
fi
export APPIMAGE_EXTRACT_AND_RUN=1
exec "$real" "${args[@]}"
WRAP

check_cli() {
    local version
    version="$("$TAURI_CLI" --version 2>/dev/null)" || fail "Could not run the Tauri CLI ($TAURI_CLI). Run npm ci first."
    version="${version##* }"
    case "$version" in
        "$EXPECTED_CLI".*) ;;
        *) fail "The Tauri CLI is $version, and scripts/appimage-wayland.sh follows the $EXPECTED_CLI bundler, which keeps the appimage plugin in <tools>/linuxdeploy-plugin-appimage-<arch>/. Look at that version's linuxdeploy.rs (2.13's: $LINUXDEPLOY_RS) and update the script, and the check, before building." ;;
    esac
}

# The cached appimage plugin is moved to waystone/ and WRAPPER put in its place.
# waystone/ is a folder of its own because linuxdeploy takes any
# linuxdeploy-plugin-appimage* beside it for the plugin.
wrap_packer() {
    local tools="$1"
    local packer="$tools/linuxdeploy-plugin-appimage-$ARCH/linuxdeploy-plugin-appimage.AppImage"
    local real="$tools/waystone/linuxdeploy-plugin-appimage.AppImage"
    mkdir -p "$(dirname "$packer")" "$(dirname "$real")"
    # A plugin there unwrapped is the bundler's download: it becomes the real one.
    if [ -f "$packer" ] && ! grep -qF "$PACKER_MARK" "$packer"; then
        mv "$packer" "$real"
    fi
    if [ ! -f "$real" ]; then
        curl --fail --silent --show-error --location --retry 5 --output "$real.part" "$PACKER_URL"
        mv "$real.part" "$real"
    fi
    chmod +x "$real"
    # The wrapper names the real plugin where it is now (the repository may have moved).
    local quoted wrapper
    quoted="$(printf '%q' "$real")"
    wrapper="${WRAPPER/REAL/"$quoted"}"
    if [ -f "$packer" ] && [ "$(cat "$packer")" = "$wrapper" ]; then
        echo "The appimage plugin already leaves libwayland out: $packer"
    else
        printf '%s\n' "$wrapper" > "$packer.part"
        chmod +x "$packer.part"
        mv "$packer.part" "$packer"
        echo "The appimage plugin now leaves libwayland out: $packer"
    fi
    [ -x "$packer" ] && grep -qF "$PACKER_MARK" "$packer" || fail "The wrapper at $packer was not written."
}

prepare() {
    check_cli
    local tools
    tools="$(tools_dir)"
    mkdir -p "$tools"
    wrap_packer "$tools"
}

# What the hook leaves a variable as, run with only the given environment. What
# the shell says on the way (a runner's profile, say) is not the hook's answer.
after_hook() {
    local hook="$1" name="$2"
    shift 2
    env -i "$@" timeout 20 bash -c '. "$1" >/dev/null 2>&1; printf %s "${!2-}"' _ "$hook" "$name" 2>/dev/null
}

check() {
    local appimage="${1:?the AppImage to check}"
    local into
    into="$(mktemp -d)"
    trap 'rm -rf "$into"' RETURN
    appimage="$(realpath "$appimage")"
    (cd "$into" && "$appimage" --appimage-extract >/dev/null)
    local root="$into/squashfs-root"
    local hook="$root/apprun-hooks/linuxdeploy-plugin-gtk.sh"
    [ -f "$hook" ] || fail "$appimage has no apprun-hooks/linuxdeploy-plugin-gtk.sh."

    # 1. Not forced onto X11: on a Wayland display the hook leaves GDK_BACKEND
    # unset (GTK then takes Wayland) or Wayland first, and one set before launch
    # stays as it was. The 2.13 hook does not touch it at all.
    local wayland kept_x11 kept_wayland
    wayland="$(after_hook "$hook" GDK_BACKEND APPDIR="$root" WAYLAND_DISPLAY=wayland-1 DISPLAY=:0)"
    kept_x11="$(after_hook "$hook" GDK_BACKEND APPDIR="$root" WAYLAND_DISPLAY=wayland-1 GDK_BACKEND=x11)"
    kept_wayland="$(after_hook "$hook" GDK_BACKEND APPDIR="$root" DISPLAY=:0 GDK_BACKEND=wayland)"
    case "$wayland" in
        "" | wayland | wayland,*) ;;
        *) fail "$appimage's AppRun hook sets GDK_BACKEND to '$wayland' on a Wayland display, so it does not run natively on Wayland. Look at what the bundler's GTK plugin now writes, and update scripts/appimage-wayland.sh." ;;
    esac
    if [ "$kept_x11" != "x11" ] || [ "$kept_wayland" != "wayland" ]; then
        fail "$appimage's AppRun hook changes a GDK_BACKEND set before launch: x11 became '$kept_x11', wayland became '$kept_wayland'."
    fi
    echo "$appimage: GDK_BACKEND is ${wayland:-left to GTK, which takes Wayland,} on a Wayland display, and one set before launch is kept."

    # 2. The desktop's settings: dconf's GSettings backend is in the AppImage, in
    # a GIO module folder the hook names, and listed in that folder's cache.
    local module_dir extra found="" dir dirs
    module_dir="$(after_hook "$hook" GIO_MODULE_DIR APPDIR="$root")"
    extra="$(after_hook "$hook" GIO_EXTRA_MODULES APPDIR="$root")"
    IFS=: read -ra dirs <<< "$module_dir:$extra"
    for dir in "${dirs[@]}"; do
        [ -n "$dir" ] || continue
        dir="$(realpath -m "$dir")"
        case "$dir/" in "$root"/*) ;; *) continue ;; esac
        if [ -f "$dir/libdconfsettings.so" ] && grep -qE '^libdconfsettings\.so:.*gsettings-backend' "$dir/giomodule.cache" 2>/dev/null; then
            found="$dir"
            break
        fi
    done
    [ -n "$found" ] || fail "$appimage has no dconf settings backend (libdconfsettings.so, listed in giomodule.cache) in the GIO module folders its hook names (GIO_MODULE_DIR '$module_dir', GIO_EXTRA_MODULES '$extra'), so it will not read the desktop's text size. Install dconf-gsettings-backend on the build machine and build again."
    local data
    data="$(after_hook "$hook" XDG_DATA_DIRS APPDIR="$root")"
    case ":$data:" in
        *:/usr/share:*) ;;
        *) fail "$appimage's hook sets XDG_DATA_DIRS to '$data', without /usr/share, so the system's settings schemas are out of reach." ;;
    esac
    echo "$appimage: dconf's settings backend is in ${found#"$root"/}, where the hook points GIO."

    # 3. No libwayland.
    local wayland_libs
    wayland_libs="$(cd "$root" && find usr/lib -name 'libwayland-*.so*' 2>/dev/null | sort | tr '\n' ' ')"
    [ -z "$wayland_libs" ] || fail "$appimage still bundles ${wayland_libs% }, which stops it at launch on newer systems. Was scripts/appimage-wayland.sh prepare run before the build, and the build made with useLocalToolsDir (npm run app:build:linux)?"
    echo "$appimage: no libwayland bundled."
}

case "${1:-}" in
    prepare) prepare ;;
    check) check "${2:-}" ;;
    *) echo "Usage: $0 prepare | check APPIMAGE" >&2; exit 2 ;;
esac
