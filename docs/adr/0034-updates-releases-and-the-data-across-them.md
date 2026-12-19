# Updates, releases, and the data across them

*Asked for by Noah on 2026-12-16, for the beta of the first real meeting (2026-12-27); built by an
agent, for Noah to review. Adds to ADR-0001 (where the data lives: an update never reaches it) and
ADR-0014 (a backup before every install; closing the window saves what is being typed). The
identifier, and so the data folder's name, changed to `com.waystone.app` in ADR-0038.*

## Updates, only when asked

Waystone checks for a new version only when someone clicks **Check for updates** in Settings ▸
Updates, and installs it only when they click **Install**: never at launch, on a timer or in the
background. It is the only thing in Waystone that goes online. Modelled on Write-ist's updater:
Tauri's updater plugin in the shell (`src-tauri/src/updates.rs`), reached through Waystone's own
commands, so the webview gets none of the plugin's permissions. Updates are signed with Waystone's
own key; its public half is in `tauri.conf.json`, the private half only in the repository's secrets.

The section is quiet: this copy's version on one line, and two icon buttons (Lucide's `refresh-cw`
and `download`), the second only once a newer version is found. The line says what happened; no
toasts.

An AppImage, the Windows installer's copy and a Mac app replace themselves. A `.deb` and a build that
was never bundled are updated by hand: the check says what is new, install is never offered.

## Nothing installs before the data is copied aside

Install first saves whatever is being typed, then the shell copies the database to
`backups/before-install-<when>-v<version>.sqlite3`, opens the copy again and checks it is whole
(`PRAGMA quick_check`, the same schema), and only then installs (`install_after_backup`). A backup
that can't be made, or isn't whole, stops the install, and Settings says so. The last 5 such copies
are kept; Settings ▸ Backups lists them as "Before an update", and any can be restored.

The data folder is the app's own, `app_local_data_dir` for `com.waystone.app`, never where the
app is installed, so installing a new version or the same one again never touches it. The
identifier changed once, from `com.nwilps.waystone`, and the data moved with it on the first launch
(ADR-0038). Where it is on each system: `docs/RELEASING.md`, "Where your data lives".

## Closing the window saves what is being typed

Text was saved after a short pause in typing, when its field was left, and when a meeting's step was
left. Closing the window did none of those, so the last few words typed, or a field kept only on
leaving its step, could be lost. Now each holds itself in `logic/saving.ts` while it has something
unsaved, and the window's close waits until all of it is saved (three seconds at most), then closes.
Opened again, the meeting continues from the dashboard at the step it was left on, with everything
on it.

## Releases

`.github/workflows/release.yml` builds Windows (the NSIS installer, for the one user), macOS (one
universal app, Apple Silicon and Intel) and the Linux AppImage (built as `build-linux.sh` builds it:
the Wayland change, Waystone's own tools folder, and the check). A `v*` tag makes a **draft**
release with `latest.json`, and stops at once, saying which, if either signing secret is missing.
Noah publishes the draft by hand. A pull request that changes the build makes the same three builds
without the secrets and without the updater's files, and keeps them as the run's artifacts: proof
the builds work, with nothing published. The apps are not code-signed: the first install on a Mac
or on Windows needs one extra click past the warning (`docs/installing-the-beta.md`).

How to release: `docs/RELEASING.md`.
