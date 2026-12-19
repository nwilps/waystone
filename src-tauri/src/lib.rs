//! Waystone's shell.
//!
//! It opens a window onto the system webview and, before the window shows,
//! opens the database in the platform's app-data folder, backs it up and
//! brings its schema up to date (ADR-0001, ADR-0003, ADR-0014). The webview
//! reaches no files or SQL of its own: it calls the typed commands in
//! `commands.rs`. The updater plugin is registered, but **nothing reaches the
//! network until someone clicks Settings' check for updates** (`updates.rs`).
//! Nothing in `setup` touches it.

pub mod backup;
pub mod commands;
pub mod database;
// DEV-TOOLS (ADR-0022): temporary; remove with src/dev.rs.
pub mod dev;
// DEV-TOOLS (ADR-0027): the wording editor; remove with src/dev_wording.rs.
pub mod dev_wording;
pub mod reports;
pub mod store;
pub mod styles;
#[cfg(desktop)]
pub mod updates;

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::Manager;

/// The open database, shared by the commands, and where its file lives.
pub struct Database {
    pub connection: Mutex<rusqlite::Connection>,
    pub path: PathBuf,
    /// Why the last automatic backup failed, if it did (ADR-0014).
    pub backup_problem: Mutex<Option<String>>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());
    // Registered so its configuration (the endpoint and the public key in
    // `tauri.conf.json`) is read, and inert: only the `update_*` commands use it.
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Updates::default());
    builder
        .setup(|app| {
            // The local folder, not the roaming one: on Windows a roaming
            // profile would copy the database between machines behind the
            // app's back, which ADR-0003 rules out.
            let folder = app.path().app_local_data_dir()?;
            // Moved from the folder of the identifier before (ADR-0038), the first time only.
            let folder = match folder.parent() {
                Some(parent) => database::carry_over(&parent.join(database::OLD_FOLDER), &folder),
                None => folder,
            };
            let path = folder.join(database::FILE_NAME);
            // A failed backup is reported, never fatal: see `database::open`.
            let opened = database::open(&path)?;
            app.manage(Database {
                connection: Mutex::new(opened.connection),
                path,
                backup_problem: Mutex::new(opened.backup_problem),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_profile,
            commands::set_profile,
            commands::set_faith,
            commands::get_onboarding,
            commands::begin_onboarding,
            commands::reach_step,
            commands::finish_meeting,
            commands::finish_meeting_with_report,
            commands::list_answers,
            commands::save_answer,
            commands::list_memories,
            commands::list_all_memories,
            commands::add_memory,
            commands::edit_memory,
            commands::set_memory_on_dashboard,
            commands::retire_memory,
            commands::remove_memory,
            commands::list_memory_spots,
            commands::save_memory_spots,
            commands::list_felt_scores,
            commands::enter_felt_score,
            commands::commit_felt_scores,
            commands::list_drafts,
            commands::get_draft,
            commands::save_draft,
            commands::list_categories,
            commands::save_category_version,
            commands::list_goals,
            commands::save_goal_version,
            commands::list_signals,
            commands::save_signal_version,
            commands::list_trajectory,
            commands::save_trajectory_version,
            commands::list_tasks,
            commands::save_task_version,
            commands::get_focus,
            commands::choose_focus,
            commands::list_check_ins,
            commands::log_check_in,
            commands::list_signal_ratings,
            commands::rate_signal,
            commands::list_backups,
            commands::get_backup_problem,
            commands::restore_backup,
            commands::list_meetings,
            commands::get_meeting,
            commands::begin_meeting,
            commands::list_meeting_skips,
            commands::skip_meeting,
            commands::list_question_draws,
            commands::save_question_draw,
            commands::get_settings,
            commands::set_report_folder,
            commands::set_early_meetings,
            commands::set_appearance,
            commands::set_signals_offered,
            commands::choose_report_folder,
            commands::list_reports,
            commands::save_report,
            commands::write_report_again,
            commands::back_up,
            commands::open_data_folder,
            #[cfg(desktop)]
            updates::get_update_status,
            #[cfg(desktop)]
            updates::update_check,
            #[cfg(desktop)]
            updates::update_download,
            #[cfg(desktop)]
            updates::update_install,
            // DEV-TOOLS (ADR-0022): temporary; remove with src/dev.rs.
            dev::dev_status,
            dev::dev_reset_current_meeting,
            dev::dev_wipe_everything,
            dev::dev_begin_scratch,
            dev::dev_end_scratch,
            dev::dev_save_flow_map,
            // DEV-TOOLS (ADR-0027): the wording editor; remove with src/dev_wording.rs.
            dev_wording::dev_read_content,
            dev_wording::dev_write_content,
        ])
        .run(tauri::generate_context!())
        .expect("Waystone could not start");
}
