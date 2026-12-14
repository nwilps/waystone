# Building Waystone

## The Linux build

```sh
npm install
npm run app:build:linux
```

This builds the `.deb` and the AppImage, with the AppImage changed to run natively on Wayland (below)
and checked once it is built. Anything after `--` goes to `tauri build`. It needs Rust and Tauri's
system dependencies, and the network the first time, when Tauri's bundler downloads its tools.

The files land in `src-tauri/target/release/bundle/`:

- `deb/Waystone_<version>_amd64.deb`
- `appimage/Waystone_<version>_amd64.AppImage`

The check expects one AppImage in `appimage/`. After a version change, delete the old one first.

`npm run app:build` is the plain `tauri build`, without the changes: its AppImage runs through
XWayland and may not start on newer systems. Use it for the `.deb` only.

## The AppImage on Wayland

Tauri's AppImage carries linuxdeploy's GTK hook, which runs before Waystone and said
`export GDK_BACKEND=x11` for every AppImage. On Wayland that put Waystone through XWayland, which on a
fractionally scaled screen (1.6, say, with `xwayland:force_zero_scaling`) drew it at 2× instead, about
a quarter too big; a `GDK_BACKEND` set by hand was overwritten.

The build changes the bundler's tools before building (`scripts/appimage-wayland.sh prepare`, which
puts them where the bundler looks for them first) and checks the AppImage it built
(`scripts/appimage-wayland.sh check`). The hook now says:

- **a Wayland display** (`WAYLAND_DISPLAY` set): `GDK_BACKEND=wayland,x11`, native Wayland, as
  `npm run app` runs, falling back to X11 if Wayland does not connect;
- **no Wayland display:** `GDK_BACKEND=x11`, as before;
- **`GDK_BACKEND` already set:** left alone. `GDK_BACKEND=x11` runs it through XWayland.

The line was there for tauri-apps/tauri#8541: an AppImage built on Ubuntu 20.04, opened on Wayland on
a newer system, stopped at once with `GLib-GIO-ERROR … Settings schema
'org.gnome.settings-daemon.plugins.xsettings' does not contain a key named 'antialiasing'`. That was
the old GTK inside the AppImage (3.24.20) reading a setting newer GNOME had removed. Build on Ubuntu
24.04 or newer (GTK 3.24.41, which runs on GNOME 46 Wayland itself), so the GTK inside does not read
it. Building on an older Ubuntu would bring the crash back on Wayland: don't, or put the line back. If
someone's system cannot show it on Wayland, `GDK_BACKEND=x11` is the way round.

**The desktop's text size.** The same hook pointed `GIO_EXTRA_MODULES` at the AppImage's own GIO
modules only, and those have no dconf backend: GTK read no desktop settings at all, so a text scaling
factor (0.7273 on Omarchy, say) was ignored and everything was drawn too big. The hook now lists the
AppImage's own folder first, then the system's (`/usr/lib/gio/modules`,
`/usr/lib/x86_64-linux-gnu/gio/modules`, `/usr/lib64/gio/modules`; those a system lacks are skipped),
then any `GIO_EXTRA_MODULES` set before launch. A module the AppImage has itself (`libgiognutls.so`)
is still its own, since the first folder wins. The system's modules were built for the system's GLib,
not the AppImage's.

`GSETTINGS_SCHEMA_DIR` was left as it is, pointing at the AppImage's own schemas. It does not hide the
user's settings: schemas only say which keys exist, and the values come from dconf, through the module
above. The system's schemas are still found, after the AppImage's, through `XDG_DATA_DIRS`, which the
hook already starts with `$APPDIR/usr/share:/usr/share`. That order is also why this does not bring
#8541 back: that crash was a schema missing a key the old GTK asked for, not a settings backend.

**No libwayland inside.** The bundler copied the build machine's `libwayland-client`, `-cursor`,
`-egl` and `-server` into the AppImage. On newer systems those are older than the system's Mesa, and
the app stopped at launch with `Could not create surfaceless EGL display: EGL_BAD_ALLOC` (a known
linuxdeploy problem). Every Linux desktop has libwayland already, so the AppImage uses the system's.
`prepare` wraps linuxdeploy's appimage plugin, the step that packs the AppImage, so that it deletes
every `libwayland-*.so*` under `usr/lib` of the AppDir first and then packs it. That is before the
bundler would sign the AppImage, so a signature would be of the file that ships.

**The tools are shared with Write-ist.** The tools folder (`$XDG_CACHE_HOME/tauri`, else
`~/.cache/tauri`) is shared by every Tauri app built on the machine, and Write-ist changes it the same
way with its own copy of the script. So Waystone's script writes exactly what Write-ist's does,
Write-ist's marks included, and keeps the real appimage plugin where Write-ist does, in `write-ist/`
in the tools folder. Whichever app is built first, the other finds the tools ready and leaves them.
The tests run Write-ist's script, copied into `test/release/fixtures/`, against Waystone's. If
Write-ist's script changes what it writes into the tools, change Waystone's to match and copy the
fixture again. To start again from untouched tools, delete the tools folder.

**A release workflow, when there is one,** must run `scripts/appimage-wayland.sh prepare` before it
builds on Linux, and `scripts/appimage-wayland.sh check` on the one AppImage after; if the check fails,
don't publish that AppImage. Write-ist's `.github/workflows/release.yml` does both.

## Trying the AppImage

On a Linux laptop, after `npm run app:build:linux`:

```sh
chmod +x src-tauri/target/release/bundle/appimage/Waystone_*.AppImage
src-tauri/target/release/bundle/appimage/Waystone_*.AppImage
```

On Wayland it should open at the same size as `npm run app`, with the desktop's text size. To see
the old behaviour for comparison, start it with `GDK_BACKEND=x11` in front.
