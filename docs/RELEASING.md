# Releasing Waystone

How a new version of Waystone gets built and put on GitHub, and how copies people already have get
it (ADR-0034). The machine does the building (`.github/workflows/release.yml`); you do four things
by hand: add two secrets once, set the version, push a tag, and publish the draft.

Modelled on Write-ist's releases; Waystone has its own signing key.

## Updates are only ever asked for

**Waystone never contacts the update server unless someone clicks.** It does not check when it
starts, in the background, or on a timer, and there are no silent updates. Updates happen only from
**Settings ▸ Updates**, which shows the version you have and two small icon buttons:

- **Check for updates** (two curved arrows in a circle) asks GitHub now, and the line beside it says
  whether this is the newest version or a newer one is ready.
- **Install** (an arrow pointing down into a tray) appears only once a newer version has been found.
  It downloads the update, saves whatever is still being typed, **backs up the data**, installs, and
  restarts in the new version. If the backup can't be made, nothing is installed, and the line says
  so.

The update server is this repository's latest published release, its `latest.json`. Each update is
signed, and Waystone installs only what Waystone's key signed.

## Where your data lives

Waystone keeps everything in one folder of its own, named for its identifier,
`com.waystone.app` (`src-tauri/src/lib.rs`, `app_local_data_dir`). Up to 0.1.2 it was
`com.nwilps.waystone`; the first launch of a newer version moves everything from that folder into
the new one (`database::carry_over`, ADR-0038):

| System | Folder |
| --- | --- |
| Windows | `%LOCALAPPDATA%\com.waystone.app` (`C:\Users\<you>\AppData\Local\com.waystone.app`) |
| macOS | `~/Library/Application Support/com.waystone.app` |
| Linux | `~/.local/share/com.waystone.app` |

In it: the database, `waystone.sqlite3` (with `-wal` and `-shm` beside it while Waystone is open),
which holds everything, the reports included; and `backups/`, the automatic copies. Settings ▸
Backups ▸ **Open data folder** opens it.

Report files (`.md`) are written to the folder you choose in Settings ▸ Reports, and only there.
Waystone never writes over one, never reads them back, and an update never touches that folder.

**The app is installed somewhere else**, so an update or a reinstall never reaches the data: on
Windows in `%LOCALAPPDATA%\Waystone` (the installer's folder, beside the data folder but not it), on
a Mac in `Applications/Waystone.app`, and on Linux wherever the AppImage file is. Installing a new
version replaces the app and nothing else. The identifier must never change: the folder is named
for it, and a new identifier would start everyone over with an empty folder
(`test/release/release.test.ts` keeps it).

One thing to know on Windows: **uninstalling** (not updating) shows a box "Delete the application
data". It is unticked; leave it unticked, or the data folder goes with the app.

### The backups

- **Before an update installs**, the database is copied to `backups/before-install-<when>-v<version>.sqlite3`,
  opened again and checked whole (`backup::before_install`). Only then does the install run; if the
  copy can't be made or isn't whole, nothing is installed. The last 5 are kept.
- **Once a day**, when Waystone opens: `daily-<date>.sqlite3`, the last 14 kept.
- **Before a new version changes the database's structure**, on its first launch:
  `before-update-v<N>.sqlite3`, the last 14 kept.

Every one is listed in Settings ▸ Backups (the copies made before an update as "Before an update")
and can be restored there. The Back up button makes a zip of everything, wherever you choose.

## 1. Add the two secrets (once)

On GitHub: the repository's **Settings ▸ Secrets and variables ▸ Actions ▸ New repository
secret**. Add both, named exactly:

| Name | Value |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | The whole contents of `/workspace/secrets/waystone-updater.key`, pasted unchanged. |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | The contents of `/workspace/secrets/waystone-updater.password`. |

The public half, `waystone-updater.key.pub`, is already in `src-tauri/tauri.conf.json`
(`plugins.updater.pubkey`).

**Keep a copy of the key file and the password somewhere safe, such as a password manager.** If
either is lost, copies already installed can never be updated again: a new key means everyone
downloads the next version by hand. Never commit them or paste them anywhere but the secret.

Without either secret, a tag's run stops before building, with a red line such as:

> The secret TAURI_SIGNING_PRIVATE_KEY is missing. Add it under Settings > Secrets and variables > Actions; see docs/RELEASING.md, step 1. Nothing was built or published.

## 2. Set the version

Pick the version (for example `0.1.1`) and put it in all three places:

- `package.json` (`"version"`), then run `npm install` so `package-lock.json` follows;
- `src-tauri/tauri.conf.json` (`"version"`);
- `src-tauri/Cargo.toml` (`version` under `[package]`), then `cargo build` in `src-tauri` so
  `Cargo.lock` follows.

In the same change, move the lines under **Unreleased** in `CHANGELOG.md` to a new section for the
version, with the date. Merge that to `main` through a pull request as usual. The updater offers a version only when it is
higher than the one installed, so every release needs a new one.

## 3. Tag and push

On an up-to-date `main`:

```sh
git tag v0.1.1
git push origin v0.1.1
```

The tag must be `v` and the version. If it is not, the workflow stops with
"The tag … does not match the app's version …".

## 4. Check the draft

Watch **Actions ▸ Release**. Each build checks its updater file before it is kept
(`scripts/verify-updater-artifact.mjs`): the `.sig` must be a real signature of exactly that file by
the key in `tauri.conf.json`, and the Mac app must be this version and run on Apple Silicon and
Intel. A build that fails the check is red, with what was wrong in one plain line. When the three
builds are green, open **Releases**: there is a **draft** named "Waystone v0.1.1". Check it has:

- Windows: a `…-setup.exe` (with its `.sig`);
- macOS: a `.dmg` for installing, and an `.app.tar.gz` (with its `.sig`) for updates, one of each,
  for Apple Silicon and Intel alike;
- Linux: an `.AppImage` (with its `.sig`);
- `latest.json`.

Its notes say "See CHANGELOG.md for what changed.", and `latest.json` carries the same words, so
change them in the draft only if you want more there; what changed is in `CHANGELOG.md`.

## 5. Publish

Press **Publish release**. From then on, anyone who clicks Check for updates sees the new version.

## How updating works on each system

- **Windows:** install runs the new installer with a small progress window and no questions; it
  closes Waystone and opens the new version. Installed for the one user, so no administrator
  password.
- **macOS:** install replaces the app and restarts.
- **Linux, AppImage:** install replaces the AppImage file and restarts.
- **Linux, `.deb`, and builds never bundled** (`npm run app`): check still says what is new, and
  install is never offered: download the new version by hand.

The first release has nothing to update from: everyone installs it by hand
(`docs/installing-the-beta.md`).

## Proof builds (no secrets, nothing published)

Every pull request that changes the workflow, `src-tauri/`, `scripts/` or the npm files runs the
same three builds. Without the secrets it leaves out the updater's files
(`src-tauri/tauri.proof.conf.json`), so it needs no key; with them it signs them, as a release
does. Either way it makes no release and publishes nothing: the apps are kept for two weeks as the
run's **Artifacts**:

- `waystone-windows`: the installer, `Waystone_<version>_x64-setup.exe`;
- `waystone-macos-universal`: `Waystone_<version>_universal.dmg`;
- `waystone-linux-appimage`: `Waystone_<version>_amd64.AppImage`.

Once the workflow is on `main`, **Actions ▸ Release ▸ Run workflow** does the same by hand.

## Building locally

`npm run app:build:linux` builds the Linux `.deb` and AppImage without the updater's files, and needs
no key (`docs/BUILDING.md`). A release adds `--config src-tauri/tauri.release.conf.json`, which turns
them on and needs the key in `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
