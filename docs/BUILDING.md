# Building Waystone

Releases for Windows, macOS and Linux are built by GitHub Actions: see `docs/RELEASING.md`. This
page is the Linux build on your own machine.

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

`npm run app:build` is the plain `tauri build`, with the shared tools and without the change: its
AppImage carries libwayland and may not start on newer systems. Use it for the `.deb` only.

## The AppImage on Wayland

Write-ist's pull request #196 fixed three problems with the AppImage that Tauri's bundler built, by
changing the bundler's tools (the Tauri CLI 2.11.5). Waystone is on the Tauri CLI 2.13, whose bundler
works differently: it already does two of the three, and the third still needs a change. The build
gets the same outcome as #196 from a different script: it changes the tools before building
(`scripts/appimage-wayland.sh prepare`) and checks the AppImage it built
(`scripts/appimage-wayland.sh check`). The check fails, and the build with it, rather than let an
AppImage go out without all three.

**1. Not forced onto X11.** The 2.11 bundler's GTK hook, which runs before Waystone, said
`export GDK_BACKEND=x11` for every AppImage. On Wayland that put the app through XWayland, which on a
fractionally scaled screen (1.6, say, with `xwayland:force_zero_scaling`) drew it at 2× instead,
about a quarter too big, and a `GDK_BACKEND` set by hand was overwritten. #196 replaced the line with
a choice: Wayland on a Wayland display, X11 otherwise.

In 2.13 the line is commented out (`# export GDK_BACKEND=x11 # Monitor this closely. AppImage used to
crash on Wayland!`), and the hook does not touch `GDK_BACKEND` at all. With nothing set, GTK 3 tries
Wayland first and X11 after it, so on a Wayland display it runs natively, as `npm run app` does. A
`GDK_BACKEND` set before launch is kept: `GDK_BACKEND=x11` runs it through XWayland. Nothing is
changed; the check runs the AppImage's hook and fails if, on a Wayland display, it leaves
`GDK_BACKEND` as anything but unset or Wayland first, or if it changes one set before launch.

The line was there for tauri-apps/tauri#8541: an AppImage built on Ubuntu 20.04, opened on Wayland on
a newer system, stopped at once with `GLib-GIO-ERROR … Settings schema
'org.gnome.settings-daemon.plugins.xsettings' does not contain a key named 'antialiasing'`. That was
the old GTK inside the AppImage (3.24.20) reading a setting newer GNOME had removed. Build on Ubuntu
24.04 or newer (GTK 3.24.41, which runs on GNOME 46 Wayland itself), so the GTK inside does not read
it. If someone's system cannot show it on Wayland, `GDK_BACKEND=x11` is the way round.

**2. The desktop's settings (its text size).** The 2.11 hook pointed `GIO_EXTRA_MODULES` at a folder
of the AppImage's own GIO modules that had no dconf backend, so GTK read no desktop settings at all:
a text scaling factor (0.7273 on Omarchy, say) was ignored and everything was drawn too big. #196
added the system's module folders after the AppImage's own.

In 2.13 the GTK plugin copies the build machine's whole GIO module folder into the AppImage
(`usr/lib/gio/modules`), runs `gio-querymodules` on it, and the hook sets `GIO_MODULE_DIR` to it.
That folder has dconf's settings backend, `libdconfsettings.so`, listed in `giomodule.cache` as a
`gsettings-backend`, built against the same GLib as the rest of the AppImage. So, as far as we can
tell from GLib's and GTK 3's sources: GSettings inside the AppImage picks the dconf backend, which
reads the user's values from their dconf database (`~/.config/dconf/user`); the schemas come from the
AppImage's own `GSETTINGS_SCHEMA_DIR`, then the system's through `XDG_DATA_DIRS`, which the hook
starts with `$APPDIR/usr/share:/usr/share`; and GTK 3 on Wayland reads
`org.gnome.desktop.interface`, `text-scaling-factor` among it, through GSettings (on X11 it reads
the desktop's XSETTINGS instead). Nothing is changed. The check fails if the AppImage has no
`libdconfsettings.so` listed in a module folder its hook names (`GIO_MODULE_DIR` or
`GIO_EXTRA_MODULES`), or if `XDG_DATA_DIRS` loses `/usr/share`.

`GIO_MODULE_DIR` replaces GLib's own module folder, so the system's other GIO modules are not loaded
(#196 added them after the AppImage's); only the dconf backend matters for the settings. The backend is
there only if the build machine has it: on Debian and Ubuntu that is `dconf-gsettings-backend`, usually
installed with GTK. If it is missing, the check says so.

**This was not tried on a real desktop.** It was built and checked on a machine without a display;
whether the AppImage takes the desktop's text size has to be seen on a laptop (below).

**3. No libwayland inside.** Still needed in 2.13. The bundler copies the build machine's
`libwayland-cursor`, `-egl` and `-server` (and in 2.11 `-client`) into the AppImage. On newer systems
those are older than the system's Mesa, and the app stopped at launch with `Could not create
surfaceless EGL display: EGL_BAD_ALLOC` (a known linuxdeploy problem). Every Linux desktop has
libwayland already, so the AppImage should use the system's.

`prepare` wraps linuxdeploy's appimage plugin, the step that packs the AppImage, as #196 did: the
wrapper deletes every `libwayland-*.so*` under `usr/lib` of the AppDir, then runs the real plugin.
That is before the bundler would sign the AppImage, so a signature would be of the file that ships.
Only where the plugin lives is different. The 2.13 bundler (`linuxdeploy.rs` in `tauri-bundler`)
keeps it in its tools folder as `linuxdeploy-plugin-appimage-<arch>/linuxdeploy-plugin-appimage.AppImage`,
downloads it only when it is not there, and copies it into `bundle/appimage/tools/` beside linuxdeploy,
which runs it from there. So the wrapper goes in the tools folder, the real plugin is moved to
`waystone/` in the same folder, and the wrapper calls it by its absolute path. The GTK plugin, which
2.11 downloaded into the tools folder, is built into the 2.13 CLI and written into
`bundle/appimage/tools/` on every build: there is nothing of it to change, and nothing that would
stay changed.

**Waystone's own tools folder.** `npm run app:build:linux` builds with `bundle.useLocalToolsDir`
(given to `tauri build --config`, not in `tauri.conf.json`), so the bundler keeps its tools in
`src-tauri/target/.tauri/`, not in the `~/.cache/tauri` that every Tauri app on the machine shares.
Write-ist's tools there (its wrapper, `~/.cache/tauri/linuxdeploy-plugin-appimage.AppImage`, and the
real plugin in `~/.cache/tauri/write-ist/`) are never read or changed, and Write-ist's own `prepare`
can run before or after Waystone's without either noticing. The first build downloads the tools into
`src-tauri/target/.tauri/` (about 36 MB); `cargo clean` deletes them, and the next build fetches them
again.

**When the CLI changes.** `prepare` stops, before building, on any Tauri CLI but 2.13: another
version's bundler may keep the plugin elsewhere, and the wrapper would not run. Read that version's
`linuxdeploy.rs`, move the wrapper, and change the version in the script. Whatever happens, the check
fails an AppImage that still has libwayland in it.

**Write-ist** is still on the 2.11.5 CLI and its own copy of the 2.11 changes. When it moves to 2.13
or later, its script needs the same change as this one: the GTK plugin's changes go, the wrapper moves
to where the new bundler takes the appimage plugin from, and the check checks the outcome. It would
best use its own tools folder too, so that the two apps' wrappers never meet.

**Everything too small on WebKitGTK 2.52.** The AppImage carries the build machine's WebKitGTK:
2.52 on Ubuntu 24.04, where Arch has 2.54. WebKitGTK 2.52 applies the page zoom (the desktop's text
size, 0.7273 on Omarchy) twice to a CSS length registered with `@property` (WebKit bug 314485), and
every WebKitGTK applies it twice to a font size written in viewport or container units (`vw`,
`cqw`). Waystone 0.1.0 used registered lengths to get round the second bug, so its AppImage drew
everything about 0.73 the size, while a local build on Arch looked right. Waystone now uses neither:
it measures the window and the containers that size words, and gives the page their sizes as plain
pixels (`app/src/ui/sizes.ts`, ADR-0015). The layout no longer depends on which WebKitGTK the
AppImage bundles; `test/app/layout-scale.test.ts` keeps it that way.

**The release workflow** (`.github/workflows/release.yml`, `docs/RELEASING.md`) builds the AppImage
the same way: on Ubuntu 24.04 with `dconf-gsettings-backend` installed, `scripts/appimage-wayland.sh
prepare`, then `tauri build` through `tauri-action` with `--config src-tauri/tauri.appimage.conf.json`
(the same `useLocalToolsDir`), then `scripts/appimage-wayland.sh check` on the one AppImage. If the
check fails, the run fails and nothing is published.

## Trying the AppImage

On a Linux laptop, after `npm run app:build:linux`:

```sh
chmod +x src-tauri/target/release/bundle/appimage/Waystone_*.AppImage
src-tauri/target/release/bundle/appimage/Waystone_*.AppImage
```

On Wayland it should open, at the same size as `npm run app`, with the desktop's text size. To see
it through XWayland for comparison, start it with `GDK_BACKEND=x11` in front.
