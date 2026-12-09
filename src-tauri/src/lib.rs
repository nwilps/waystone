//! Waystone's shell.
//!
//! It opens a window onto the system webview and, before the window shows,
//! opens the database in the platform's app-data folder and brings its schema
//! up to date (ADR-0001, ADR-0003). The webview reaches no files or SQL of its
//! own; the commands that read and write the database arrive with the screens
//! that need them.

pub mod database;

use std::sync::Mutex;
use tauri::Manager;

/// The open database, shared by the commands to come.
pub struct Database(pub Mutex<rusqlite::Connection>);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // The local folder, not the roaming one: on Windows a roaming
            // profile would copy the database between machines behind the
            // app's back, which ADR-0003 rules out.
            let folder = app.path().app_local_data_dir()?;
            let connection = database::open(&folder.join(database::FILE_NAME))?;
            app.manage(Database(Mutex::new(connection)));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Waystone could not start");
}
