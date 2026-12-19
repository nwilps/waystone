//! **Updates, only when asked** (Settings ▸ Updates, ADR-0034). Modelled on
//! Write-ist's.
//!
//! Waystone never goes online on its own: nothing here runs at launch, on a
//! timer, or in the background. The one state below starts `Unchecked` and is
//! changed only by the commands Settings' two icon buttons call: check
//! (`update_check`), then install (`update_download`, then `update_install`
//! once the page has saved what is being typed). This is the only part of
//! Waystone that reaches the network, through the official updater plugin;
//! the webview is given none of the plugin's own permissions
//! (`capabilities/default.json`).
//!
//! **Nothing is installed until the data is copied aside.** `update_install`
//! makes a backup of the database first (`backup::before_install`), checks
//! the copy is whole, and installs only if it is; a failed backup stops the
//! install and says so (`install_after_backup`, tested below). The data
//! folder is the app's own, outside wherever the app is installed, so an
//! install or a reinstall never reaches it (docs/RELEASING.md).
//!
//! How a copy is brought up to date is its `Route`. An AppImage, the Windows
//! installer's copy and a Mac app replace themselves through the plugin. A
//! `.deb`, an `.rpm`, and a binary that was never bundled (`tauri dev`) are
//! always updated by hand: the check still says what is new, and install is
//! never offered.

use crate::{backup, Database};
use serde::Serialize;
use std::sync::Mutex;
use tauri::utils::config::BundleType;
use tauri_plugin_updater::{Update, UpdaterExt};

/// Where the update stands, as Settings draws it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub enum Phase {
    /// Nobody has asked. Where every launch starts, and stays until a click.
    #[default]
    Unchecked,
    Checking,
    UpToDate,
    Available { version: String },
    Downloading { version: String, percent: Option<u8> },
    /// Downloaded and verified; installed once the data is backed up.
    Ready { version: String },
    Installing { version: String },
    /// The last step asked for did not work. `version` is the update still on
    /// offer, if one was found before it failed.
    Failed { step: Step, version: Option<String> },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Step {
    Check,
    Download,
    /// The backup before installing could not be made: nothing was installed.
    Backup,
    Install,
}

/// What a click finds when it arrives.
#[derive(Debug, PartialEq, Eq)]
pub enum Refused {
    /// Something is already running: one at a time.
    Busy,
    /// Install was clicked with no update found.
    NothingToInstall,
}

impl Refused {
    fn said(&self) -> String {
        match self {
            Refused::Busy => "Waystone is already doing that.".to_string(),
            Refused::NothingToInstall => "There is no update to install.".to_string(),
        }
    }
}

/// What install has to do first.
#[derive(Debug, PartialEq, Eq)]
pub enum Needs {
    Download,
    /// Downloaded already, by an earlier click.
    Nothing,
}

/// The state machine, on its own: no network and no plugin, so it is tested
/// as it is (below).
#[derive(Debug, Default)]
pub struct Machine {
    phase: Phase,
    /// The version found by the last check that found one.
    offered: Option<String>,
    /// Whether `offered` has been downloaded.
    downloaded: bool,
}

impl Machine {
    pub fn phase(&self) -> &Phase {
        &self.phase
    }

    fn busy(&self) -> bool {
        matches!(self.phase, Phase::Checking | Phase::Downloading { .. } | Phase::Installing { .. })
    }

    pub fn begin_check(&mut self) -> Result<(), Refused> {
        if self.busy() {
            return Err(Refused::Busy);
        }
        self.phase = Phase::Checking;
        Ok(())
    }

    /// The check answered: `Some` with the newer version, `None` when this is the newest.
    pub fn checked(&mut self, answer: Result<Option<String>, ()>) {
        self.phase = match answer {
            Ok(Some(version)) => {
                if self.offered.as_deref() != Some(&version) {
                    self.downloaded = false;
                }
                self.offered = Some(version.clone());
                if self.downloaded {
                    Phase::Ready { version }
                } else {
                    Phase::Available { version }
                }
            }
            Ok(None) => {
                self.offered = None;
                self.downloaded = false;
                Phase::UpToDate
            }
            Err(()) => Phase::Failed { step: Step::Check, version: self.offered.clone() },
        };
    }

    /// Install was clicked: whether there is anything to fetch first.
    pub fn begin_download(&mut self) -> Result<Needs, Refused> {
        if self.busy() {
            return Err(Refused::Busy);
        }
        let Some(version) = self.offered.clone() else {
            return Err(Refused::NothingToInstall);
        };
        if self.downloaded {
            return Ok(Needs::Nothing);
        }
        self.phase = Phase::Downloading { version, percent: None };
        Ok(Needs::Download)
    }

    pub fn progress(&mut self, received: u64, total: Option<u64>) {
        if let Phase::Downloading { percent, .. } = &mut self.phase {
            *percent = total
                .filter(|&total| total > 0)
                .map(|total| (received.min(total) * 100 / total) as u8);
        }
    }

    pub fn download_finished(&mut self, worked: bool) {
        let version = self.offered.clone();
        if worked {
            self.downloaded = true;
            self.phase = Phase::Ready { version: version.unwrap_or_default() };
        } else {
            self.phase = Phase::Failed { step: Step::Download, version };
        }
    }

    pub fn begin_install(&mut self) -> Result<(), Refused> {
        if self.busy() {
            return Err(Refused::Busy);
        }
        match (&self.offered, self.downloaded) {
            (Some(version), true) => {
                self.phase = Phase::Installing { version: version.clone() };
                Ok(())
            }
            _ => Err(Refused::NothingToInstall),
        }
    }

    /// The install stopped at `step`: the backup, or the install itself.
    pub fn install_stopped(&mut self, step: Step) {
        self.phase = Phase::Failed { step, version: self.offered.clone() };
    }
}

/// Why an install did not happen.
#[derive(Debug, PartialEq, Eq)]
pub enum Stopped {
    /// The data could not be copied aside, so nothing was installed.
    Backup(String),
    Install(String),
}

/// **The rule:** back the data up, and install only if that worked. The two
/// are passed in, so the rule is tested without a database or an update.
pub fn install_after_backup<B>(
    backup: impl FnOnce() -> Result<B, String>,
    install: impl FnOnce() -> Result<(), String>,
) -> Result<B, Stopped> {
    let made = backup().map_err(Stopped::Backup)?;
    install().map_err(Stopped::Install)?;
    Ok(made)
}

/// The one updater state, managed by the app. Empty until a click.
#[derive(Default)]
pub struct Updates(Mutex<Held>);

#[derive(Default)]
struct Held {
    machine: Machine,
    found: Option<Update>,
    bytes: Option<Vec<u8>>,
}

impl Updates {
    fn held(&self) -> std::sync::MutexGuard<'_, Held> {
        self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// What the webview is told (`app/src/logic/updates.ts`).
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// This copy's version, from `tauri.conf.json`.
    pub current: String,
    pub state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub percent: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub failed: Option<Step>,
    /// Whether this copy can replace itself.
    pub installable: bool,
}

pub fn status_of(phase: &Phase, current: String, route: Route) -> Status {
    let (state, version, percent, failed) = match phase {
        Phase::Unchecked => ("unchecked", None, None, None),
        Phase::Checking => ("checking", None, None, None),
        Phase::UpToDate => ("up-to-date", None, None, None),
        Phase::Available { version } => ("available", Some(version.clone()), None, None),
        Phase::Downloading { version, percent } => ("downloading", Some(version.clone()), *percent, None),
        Phase::Ready { version } => ("ready", Some(version.clone()), None, None),
        Phase::Installing { version } => ("installing", Some(version.clone()), None, None),
        Phase::Failed { step, version } => ("failed", version.clone(), None, Some(*step)),
    };
    Status { current, state, version, percent, failed, installable: route == Route::Itself }
}

/// How this copy is brought up to date.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Route {
    /// The updater replaces it: an AppImage, the Windows installer's copy, or a Mac app.
    Itself,
    /// The new version is downloaded from the releases page.
    ByHand,
}

/// The route for a copy bundled as `bundle`.
pub fn route_for(bundle: Option<BundleType>) -> Route {
    match bundle {
        Some(BundleType::AppImage | BundleType::Nsis | BundleType::Msi | BundleType::App | BundleType::Dmg) => Route::Itself,
        _ => Route::ByHand,
    }
}

fn route() -> Route {
    route_for(tauri::utils::platform::bundle_type())
}

fn status(app: &tauri::AppHandle, updates: &Updates) -> Status {
    status_of(updates.held().machine.phase(), app.package_info().version.to_string(), route())
}

/// Where things stand. Reads only; never goes online.
#[tauri::command]
pub fn get_update_status(app: tauri::AppHandle, updates: tauri::State<'_, Updates>) -> Status {
    status(&app, &updates)
}

/// Check for updates: ask the releases page now.
#[tauri::command(async)]
pub async fn update_check(app: tauri::AppHandle, updates: tauri::State<'_, Updates>) -> Result<Status, String> {
    updates.held().machine.begin_check().map_err(|refused| refused.said())?;
    let answer = match app.updater() {
        Ok(updater) => updater.check().await.map_err(|error| error.to_string()),
        Err(error) => Err(error.to_string()),
    };
    {
        let mut held = updates.held();
        match answer {
            Ok(found) => {
                let version = found.as_ref().map(|update| update.version.clone());
                if version.is_none() || held.found.as_ref().map(|update| &update.version) != version.as_ref() {
                    held.bytes = None;
                }
                held.found = found;
                held.machine.checked(Ok(version));
            }
            Err(error) => {
                eprintln!("Waystone could not check for updates: {error}");
                held.machine.checked(Err(()));
            }
        }
    }
    Ok(status(&app, &updates))
}

/// The first half of installing: fetch the update and check its signature,
/// unless an earlier click already has. `get_update_status` says how far it has got.
#[tauri::command(async)]
pub async fn update_download(app: tauri::AppHandle, updates: tauri::State<'_, Updates>) -> Result<Status, String> {
    if route() == Route::ByHand {
        return Err("This copy of Waystone cannot update itself.".to_string());
    }
    let update = {
        let mut held = updates.held();
        match held.machine.begin_download().map_err(|refused| refused.said())? {
            Needs::Nothing => return Ok(status_of(held.machine.phase(), app.package_info().version.to_string(), route())),
            Needs::Download => held.found.clone(),
        }
    };
    let Some(update) = update else {
        updates.held().machine.download_finished(false);
        return Ok(status(&app, &updates));
    };
    let mut received: u64 = 0;
    let fetched = update
        .download(
            |chunk, total| {
                received += chunk as u64;
                updates.held().machine.progress(received, total);
            },
            || {},
        )
        .await;
    {
        let mut held = updates.held();
        match fetched {
            Ok(bytes) => {
                held.bytes = Some(bytes);
                held.machine.download_finished(true);
            }
            Err(error) => {
                eprintln!("Waystone could not download the update: {error}");
                held.machine.download_finished(false);
            }
        }
    }
    Ok(status(&app, &updates))
}

/// The second half, called only once the page has saved what is being typed:
/// back the data up, and only then install and start again in the new
/// version. On Windows the installer closes Waystone and opens the new one
/// itself.
#[tauri::command(async)]
pub async fn update_install(
    app: tauri::AppHandle,
    updates: tauri::State<'_, Updates>,
    db: tauri::State<'_, Database>,
) -> Result<(), String> {
    if route() == Route::ByHand {
        return Err("This copy of Waystone cannot update itself.".to_string());
    }
    // DEV-TOOLS (ADR-0022): temporary. A scratch run's database is a copy:
    // backing that up would not be backing up the data.
    crate::dev::refuse_in_scratch()?;
    let (update, bytes) = {
        let mut held = updates.held();
        held.machine.begin_install().map_err(|refused| refused.said())?;
        (held.found.clone(), held.bytes.take())
    };
    let (Some(update), Some(bytes)) = (update, bytes) else {
        updates.held().machine.install_stopped(Step::Install);
        return Err("The download was not there.".to_string());
    };
    let outcome = {
        // Held until the install is done, so nothing is written between the
        // copy and the install.
        let connection = db.connection.lock().map_err(|_| "The database is unavailable.".to_string());
        install_after_backup(
            || {
                let connection = connection.as_deref().map_err(Clone::clone)?;
                let made = backup::before_install(connection, &backup::folder_for(&db.path), &update.version)?;
                // Everything in the database file itself, not waiting in its log.
                let _ = connection.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
                Ok(made)
            },
            || update.install(&bytes).map_err(|error| error.to_string()),
        )
    };
    match outcome {
        Ok(_) => app.restart(),
        Err(stopped) => {
            let (step, error) = match stopped {
                Stopped::Backup(error) => (Step::Backup, error),
                Stopped::Install(error) => (Step::Install, error),
            };
            eprintln!("Waystone did not install the update: {error}");
            let mut held = updates.held();
            held.bytes = Some(bytes);
            held.machine.install_stopped(step);
            Err(error)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    fn found(version: &str) -> Result<Option<String>, ()> {
        Ok(Some(version.to_string()))
    }

    #[test]
    fn starts_unchecked_and_nothing_but_a_click_moves_it() {
        let updates = Updates::default();
        let held = updates.held();
        assert_eq!(held.machine.phase(), &Phase::Unchecked);
        assert!(held.found.is_none() && held.bytes.is_none());
        let status = status_of(held.machine.phase(), "0.1.0".to_string(), Route::Itself);
        assert_eq!(status.state, "unchecked");
        assert_eq!(status.version, None);
    }

    #[test]
    fn a_check_says_up_to_date_or_what_is_new() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        assert_eq!(machine.phase(), &Phase::Checking);
        machine.checked(Ok(None));
        assert_eq!(machine.phase(), &Phase::UpToDate);
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        assert_eq!(machine.phase(), &Phase::Available { version: "0.1.1".to_string() });
    }

    #[test]
    fn a_failed_check_keeps_what_an_earlier_one_found() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        machine.checked(Err(()));
        assert_eq!(machine.phase(), &Phase::Failed { step: Step::Check, version: None });
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        machine.begin_check().unwrap();
        machine.checked(Err(()));
        assert_eq!(machine.phase(), &Phase::Failed { step: Step::Check, version: Some("0.1.1".to_string()) });
        assert_eq!(machine.begin_download(), Ok(Needs::Download));
    }

    #[test]
    fn install_with_nothing_found_is_refused() {
        let mut machine = Machine::default();
        assert_eq!(machine.begin_download(), Err(Refused::NothingToInstall));
        assert_eq!(machine.begin_install(), Err(Refused::NothingToInstall));
        machine.begin_check().unwrap();
        machine.checked(Ok(None));
        assert_eq!(machine.begin_download(), Err(Refused::NothingToInstall));
        // Found, but not downloaded: nothing to install yet.
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        assert_eq!(machine.begin_install(), Err(Refused::NothingToInstall));
    }

    #[test]
    fn downloads_with_progress_then_is_ready() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        assert_eq!(machine.begin_download(), Ok(Needs::Download));
        machine.progress(0, None);
        assert_eq!(machine.phase(), &Phase::Downloading { version: "0.1.1".to_string(), percent: None });
        machine.progress(250, Some(1000));
        assert_eq!(machine.phase(), &Phase::Downloading { version: "0.1.1".to_string(), percent: Some(25) });
        machine.progress(2000, Some(1000));
        assert_eq!(machine.phase(), &Phase::Downloading { version: "0.1.1".to_string(), percent: Some(100) });
        machine.download_finished(true);
        assert_eq!(machine.phase(), &Phase::Ready { version: "0.1.1".to_string() });
        machine.begin_install().unwrap();
        assert_eq!(machine.phase(), &Phase::Installing { version: "0.1.1".to_string() });
    }

    #[test]
    fn a_second_click_after_a_download_does_not_fetch_again() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        machine.begin_download().unwrap();
        machine.download_finished(true);
        assert_eq!(machine.begin_download(), Ok(Needs::Nothing));
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        assert_eq!(machine.phase(), &Phase::Ready { version: "0.1.1".to_string() });
        machine.begin_check().unwrap();
        machine.checked(found("0.1.2"));
        assert_eq!(machine.begin_download(), Ok(Needs::Download));
    }

    #[test]
    fn one_thing_at_a_time() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        assert_eq!(machine.begin_check(), Err(Refused::Busy));
        machine.checked(found("0.1.1"));
        machine.begin_download().unwrap();
        assert_eq!(machine.begin_check(), Err(Refused::Busy));
        assert_eq!(machine.begin_install(), Err(Refused::Busy));
    }

    #[test]
    fn a_stopped_backup_or_install_can_be_tried_again_without_fetching() {
        let mut machine = Machine::default();
        machine.begin_check().unwrap();
        machine.checked(found("0.1.1"));
        machine.begin_download().unwrap();
        machine.download_finished(false);
        assert_eq!(machine.phase(), &Phase::Failed { step: Step::Download, version: Some("0.1.1".to_string()) });
        assert_eq!(machine.begin_download(), Ok(Needs::Download));
        machine.download_finished(true);
        machine.begin_install().unwrap();
        machine.install_stopped(Step::Backup);
        assert_eq!(machine.phase(), &Phase::Failed { step: Step::Backup, version: Some("0.1.1".to_string()) });
        assert_eq!(machine.begin_download(), Ok(Needs::Nothing));
        machine.begin_install().unwrap();
        machine.install_stopped(Step::Install);
        assert_eq!(machine.phase(), &Phase::Failed { step: Step::Install, version: Some("0.1.1".to_string()) });
        assert!(machine.begin_install().is_ok());
    }

    #[test]
    fn nothing_is_installed_unless_the_backup_was_made() {
        let installed = Cell::new(false);
        let stopped = install_after_backup(
            || Err::<(), _>("The backup couldn't be made (disk full).".to_string()),
            || {
                installed.set(true);
                Ok(())
            },
        );
        assert_eq!(stopped, Err(Stopped::Backup("The backup couldn't be made (disk full).".to_string())));
        assert!(!installed.get(), "the install must not run after a failed backup");

        let order = std::cell::RefCell::new(Vec::new());
        let done = install_after_backup(
            || {
                order.borrow_mut().push("backup");
                Ok("copy")
            },
            || {
                order.borrow_mut().push("install");
                Ok(())
            },
        );
        assert_eq!(done, Ok("copy"));
        assert_eq!(*order.borrow(), ["backup", "install"]);

        let failed = install_after_backup(|| Ok(()), || Err("no space".to_string()));
        assert_eq!(failed, Err(Stopped::Install("no space".to_string())));
    }

    #[test]
    fn the_backup_before_an_install_is_a_real_copy_of_the_data() {
        // The same calls `update_install` makes, on a real database file.
        let folder = std::env::temp_dir().join(format!("waystone-updates-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        let path = folder.join(crate::database::FILE_NAME);
        let connection = crate::database::open(&path).unwrap().connection;
        connection
            .execute_batch("INSERT INTO categories (id, created_at, device_id) VALUES ('mind', 't', 'd');")
            .unwrap();
        let installed = Cell::new(false);
        let made = install_after_backup(
            || backup::before_install(&connection, &backup::folder_for(&path), "0.2.0"),
            || {
                installed.set(true);
                Ok(())
            },
        )
        .unwrap();
        assert!(installed.get());
        let copy = rusqlite::Connection::open(&made).unwrap();
        let kept: i64 = copy.query_row("SELECT count(*) FROM categories WHERE id = 'mind'", [], |r| r.get(0)).unwrap();
        assert_eq!(kept, 1);

        // With no backup possible (a file where the backups folder goes), no install.
        let blocked = folder.join("blocked");
        std::fs::write(&blocked, "not a folder").unwrap();
        installed.set(false);
        let stopped = install_after_backup(
            || backup::before_install(&connection, &blocked, "0.2.0"),
            || {
                installed.set(true);
                Ok(())
            },
        );
        assert!(matches!(stopped, Err(Stopped::Backup(_))));
        assert!(!installed.get());
        // Closed before the folder goes: Windows won't delete an open file.
        drop((copy, connection));
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn each_bundle_has_its_route() {
        assert_eq!(route_for(Some(BundleType::AppImage)), Route::Itself);
        assert_eq!(route_for(Some(BundleType::Nsis)), Route::Itself);
        assert_eq!(route_for(Some(BundleType::Msi)), Route::Itself);
        assert_eq!(route_for(Some(BundleType::App)), Route::Itself);
        assert_eq!(route_for(Some(BundleType::Dmg)), Route::Itself);
        assert_eq!(route_for(Some(BundleType::Deb)), Route::ByHand);
        assert_eq!(route_for(Some(BundleType::Rpm)), Route::ByHand);
        assert_eq!(route_for(None), Route::ByHand);
    }

    #[test]
    fn the_webview_is_told_in_its_own_words() {
        let status = status_of(
            &Phase::Downloading { version: "0.1.1".to_string(), percent: Some(40) },
            "0.1.0".to_string(),
            Route::Itself,
        );
        assert_eq!(
            serde_json::to_value(&status).unwrap(),
            serde_json::json!({ "current": "0.1.0", "state": "downloading", "version": "0.1.1", "percent": 40, "installable": true })
        );
        let failed = status_of(&Phase::Failed { step: Step::Backup, version: Some("0.1.1".to_string()) }, "0.1.0".to_string(), Route::ByHand);
        assert_eq!(
            serde_json::to_value(&failed).unwrap(),
            serde_json::json!({ "current": "0.1.0", "state": "failed", "version": "0.1.1", "failed": "backup", "installable": false })
        );
    }
}
