//! The Tauri commands: the only way the webview reads or writes data. Each is
//! a typed call into `store.rs`; none takes SQL (ADR-0003). The TypeScript
//! side is `app/src/data/client.ts`.

use crate::store::{self, Result};
use crate::{backup, database, reports, Database};
use rusqlite::Connection;
use serde_json::Value;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

fn with<T>(db: &State<Database>, f: impl FnOnce(&mut Connection) -> Result<T>) -> Result<T> {
    let mut connection = db
        .connection
        .lock()
        .map_err(|_| "The database is unavailable.".to_string())?;
    f(&mut connection)
}

#[tauri::command]
pub fn get_profile(db: State<Database>) -> Result<store::Profile> {
    with(&db, |c| store::profile(c))
}

#[tauri::command]
pub fn set_profile(db: State<Database>, name: String, birthday: String) -> Result<store::Profile> {
    with(&db, |c| store::set_profile(c, &name, &birthday))
}

#[tauri::command]
pub fn set_faith(
    db: State<Database>,
    faith: String,
    tradition: Option<String>,
) -> Result<store::Profile> {
    with(&db, |c| store::set_faith(c, &faith, tradition.as_deref()))
}

#[tauri::command]
pub fn get_onboarding(db: State<Database>) -> Result<store::Onboarding> {
    with(&db, |c| store::onboarding(c))
}

#[tauri::command]
pub fn begin_onboarding(
    db: State<Database>,
    period_start: String,
    period_end: String,
) -> Result<store::Onboarding> {
    with(&db, |c| {
        store::begin_onboarding(c, &period_start, &period_end)
    })
}

#[tauri::command]
pub fn reach_step(
    db: State<Database>,
    meeting_id: String,
    step: String,
) -> Result<store::StepReached> {
    with(&db, |c| store::reach_step(c, &meeting_id, &step))
}

#[tauri::command]
pub fn finish_meeting(db: State<Database>, meeting_id: String) -> Result<store::Meeting> {
    with(&db, |c| store::finish_meeting(c, &meeting_id))
}

/// Finishes a meeting and keeps its report in one step (ADR-0002), then
/// writes the file. The page builds the report before the meeting is marked
/// finished, so a meeting never ends without its report. If the file can't
/// be written, Waystone's copy is kept and the problem comes back with it.
#[tauri::command]
pub fn finish_meeting_with_report(
    db: State<Database>,
    meeting_id: String,
    file_name: String,
    markdown: String,
) -> Result<store::FinishedMeeting> {
    with(&db, |c| {
        let (meeting, kept) = store::finish_with_report(c, &meeting_id, &file_name, &markdown)?;
        let folder = store::settings(c)?.report_folder;
        let report = reports::write_out(folder.as_deref(), &kept.file_name, &kept.markdown);
        Ok(store::FinishedMeeting { meeting, report })
    })
}

#[tauri::command]
pub fn list_answers(db: State<Database>, meeting_id: String) -> Result<Vec<store::Answer>> {
    with(&db, |c| store::answers(c, &meeting_id))
}

#[tauri::command]
pub fn save_answer(
    db: State<Database>,
    meeting_id: String,
    bucket: String,
    prompt: String,
    answer: String,
) -> Result<()> {
    with(&db, |c| {
        store::save_answer(c, &meeting_id, &bucket, &prompt, &answer)
    })
}

#[tauri::command]
pub fn list_memories(db: State<Database>, meeting_id: String) -> Result<Vec<store::Memory>> {
    with(&db, |c| store::memories(c, &meeting_id))
}

#[tauri::command]
pub fn list_all_memories(db: State<Database>) -> Result<Vec<store::Memory>> {
    with(&db, |c| store::all_memories(c))
}

#[tauri::command]
pub fn add_memory(db: State<Database>, input: store::NewMemory) -> Result<store::Memory> {
    with(&db, |c| store::add_memory(c, &input))
}

#[tauri::command]
pub fn edit_memory(db: State<Database>, id: String, text: String, year: Option<i64>) -> Result<()> {
    with(&db, |c| store::edit_memory(c, &id, &text, year))
}

#[tauri::command]
pub fn set_memory_on_dashboard(db: State<Database>, id: String, on: bool) -> Result<()> {
    with(&db, |c| store::set_memory_on_dashboard(c, &id, on))
}

#[tauri::command]
pub fn list_memory_spots(
    db: State<Database>,
    meeting_id: String,
) -> Result<Vec<store::MemorySpot>> {
    with(&db, |c| store::memory_spots(c, &meeting_id))
}

#[tauri::command]
pub fn save_memory_spots(
    db: State<Database>,
    meeting_id: String,
    spots: Vec<store::NewMemorySpot>,
) -> Result<Vec<store::MemorySpot>> {
    with(&db, |c| store::save_memory_spots(c, &meeting_id, &spots))
}

#[tauri::command]
pub fn retire_memory(db: State<Database>, id: String, reason: Option<String>) -> Result<()> {
    with(&db, |c| store::retire_memory(c, &id, reason.as_deref()))
}

#[tauri::command]
pub fn remove_memory(db: State<Database>, id: String) -> Result<()> {
    with(&db, |c| store::remove_memory(c, &id))
}

#[tauri::command]
pub fn list_felt_scores(db: State<Database>, meeting_id: String) -> Result<Vec<store::FeltScore>> {
    with(&db, |c| store::felt_scores(c, &meeting_id))
}

#[tauri::command]
pub fn enter_felt_score(
    db: State<Database>,
    input: store::NewFeltScore,
) -> Result<store::FeltScore> {
    with(&db, |c| store::enter_felt_score(c, &input))
}

#[tauri::command]
pub fn commit_felt_scores(
    db: State<Database>,
    meeting_id: String,
    scores: Vec<store::FeltToCommit>,
) -> Result<Vec<store::FeltScore>> {
    with(&db, |c| store::commit_felt_scores(c, &meeting_id, &scores))
}

#[tauri::command]
pub fn list_drafts(db: State<Database>, prefix: String) -> Result<Vec<store::Draft>> {
    with(&db, |c| store::drafts(c, &prefix))
}

#[tauri::command]
pub fn get_draft(db: State<Database>, key: String) -> Result<Option<String>> {
    with(&db, |c| store::draft(c, &key))
}

#[tauri::command]
pub fn save_draft(db: State<Database>, key: String, text: Option<String>) -> Result<()> {
    with(&db, |c| store::save_draft(c, &key, text.as_deref()))
}

#[tauri::command]
pub fn list_categories(db: State<Database>) -> Result<Vec<store::Category>> {
    with(&db, |c| store::categories(c))
}

#[tauri::command]
pub fn save_category_version(
    db: State<Database>,
    input: store::NewCategoryVersion,
) -> Result<store::Category> {
    with(&db, |c| store::save_category_version(c, &input))
}

#[tauri::command]
pub fn list_goals(db: State<Database>) -> Result<Vec<store::Goal>> {
    with(&db, |c| store::goals(c))
}

#[tauri::command]
pub fn save_goal_version(db: State<Database>, input: store::NewGoalVersion) -> Result<store::Goal> {
    with(&db, |c| store::save_goal_version(c, &input))
}

#[tauri::command]
pub fn list_signals(db: State<Database>) -> Result<Vec<store::Signal>> {
    with(&db, |c| store::signals(c))
}

#[tauri::command]
pub fn save_signal_version(
    db: State<Database>,
    input: store::NewSignalVersion,
) -> Result<store::Signal> {
    with(&db, |c| store::save_signal_version(c, &input))
}

#[tauri::command]
pub fn list_trajectory(db: State<Database>) -> Result<Vec<store::TrajectoryItem>> {
    with(&db, |c| store::trajectory(c))
}

#[tauri::command]
pub fn save_trajectory_version(
    db: State<Database>,
    input: store::NewTrajectoryVersion,
) -> Result<store::TrajectoryItem> {
    with(&db, |c| store::save_trajectory_version(c, &input))
}

#[tauri::command]
pub fn list_tasks(db: State<Database>) -> Result<Vec<store::Task>> {
    with(&db, |c| store::tasks(c))
}

#[tauri::command]
pub fn save_task_version(db: State<Database>, input: store::NewTaskVersion) -> Result<store::Task> {
    with(&db, |c| store::save_task_version(c, &input))
}

#[tauri::command]
pub fn get_focus(db: State<Database>, quarter: String) -> Result<Option<store::Focus>> {
    with(&db, |c| store::focus(c, &quarter))
}

#[tauri::command]
pub fn choose_focus(
    db: State<Database>,
    quarter: String,
    category_id: Option<String>,
    reason: Option<String>,
    meeting_id: Option<String>,
) -> Result<store::Focus> {
    with(&db, |c| {
        store::choose_focus(
            c,
            &quarter,
            category_id.as_deref(),
            &reason,
            meeting_id.as_deref(),
        )
    })
}

#[tauri::command]
pub fn list_check_ins(
    db: State<Database>,
    start: String,
    end: String,
) -> Result<Vec<store::CheckIn>> {
    with(&db, |c| store::check_ins(c, &start, &end))
}

#[tauri::command]
pub fn log_check_in(
    db: State<Database>,
    goal_id: String,
    day: String,
    value: Value,
) -> Result<store::CheckIn> {
    with(&db, |c| store::log_check_in(c, &goal_id, &day, &value))
}

#[tauri::command]
pub fn list_signal_ratings(
    db: State<Database>,
    start: String,
    end: String,
) -> Result<Vec<store::SignalRating>> {
    with(&db, |c| store::signal_ratings(c, &start, &end))
}

#[tauri::command]
pub fn rate_signal(
    db: State<Database>,
    signal_id: String,
    day: String,
    rating: Option<i64>,
) -> Result<store::SignalRating> {
    with(&db, |c| store::rate_signal(c, &signal_id, &day, rating))
}

#[tauri::command]
pub fn list_backups(db: State<Database>) -> Result<Vec<backup::Backup>> {
    backup::list(&backup::folder_for(&db.path))
}

/// Why the automatic backup failed when Waystone last opened, if it did.
#[tauri::command]
pub fn get_backup_problem(db: State<Database>) -> Result<Option<String>> {
    db.backup_problem
        .lock()
        .map(|p| p.clone())
        .map_err(|_| "The database is unavailable.".to_string())
}

/// Replaces the database with a backup, after copying the current one aside.
/// The page reloads afterwards, as everything it holds may have changed.
#[tauri::command]
pub fn restore_backup(db: State<Database>, file_name: String) -> Result<()> {
    crate::dev::refuse_in_scratch()?; // DEV-TOOLS (ADR-0022): temporary.
    let folder = backup::folder_for(&db.path);
    let source = backup::resolve(&folder, &file_name)?;
    let mut connection = db
        .connection
        .lock()
        .map_err(|_| "The database is unavailable.".to_string())?;
    backup::before_restore(&connection, &folder)?;
    // Close the file before replacing it.
    *connection = Connection::open_in_memory().map_err(|e| e.to_string())?;
    for suffix in ["-wal", "-shm"] {
        let side = db
            .path
            .with_file_name(format!("{}{suffix}", database::FILE_NAME));
        let _ = std::fs::remove_file(side);
    }
    let copied = std::fs::copy(&source, &db.path)
        .map_err(|e| format!("The backup couldn't be restored ({e})."));
    // Reopen whatever is there now, so the app keeps working even if the copy failed.
    let opened = database::open(&db.path).map_err(|e| e.to_string())?;
    *connection = opened.connection;
    if let Ok(mut problem) = db.backup_problem.lock() {
        *problem = opened.backup_problem;
    }
    copied.map(|_| ())
}

#[tauri::command]
pub fn list_meetings(db: State<Database>) -> Result<Vec<store::Meeting>> {
    with(&db, |c| store::meetings(c))
}

#[tauri::command]
pub fn get_meeting(db: State<Database>, meeting_id: String) -> Result<store::MeetingState> {
    with(&db, |c| store::meeting(c, &meeting_id))
}

#[tauri::command]
pub fn begin_meeting(
    db: State<Database>,
    kind: String,
    period_start: String,
    period_end: String,
) -> Result<store::MeetingState> {
    with(&db, |c| {
        store::begin_meeting(c, &kind, &period_start, &period_end)
    })
}

#[tauri::command]
pub fn list_meeting_skips(db: State<Database>) -> Result<Vec<store::MeetingSkip>> {
    with(&db, |c| store::meeting_skips(c))
}

#[tauri::command]
pub fn skip_meeting(
    db: State<Database>,
    kind: String,
    period_start: String,
    period_end: String,
    reason: String,
) -> Result<store::MeetingSkip> {
    with(&db, |c| {
        store::skip_meeting(c, &kind, &period_start, &period_end, &reason)
    })
}

#[tauri::command]
pub fn list_question_draws(db: State<Database>, kind: String) -> Result<Vec<store::QuestionDraw>> {
    with(&db, |c| store::question_draws(c, &kind))
}

#[tauri::command]
pub fn save_question_draw(
    db: State<Database>,
    meeting_id: String,
    questions: Vec<store::DrawnQuestion>,
) -> Result<Vec<store::QuestionDraw>> {
    with(&db, |c| {
        store::save_question_draw(c, &meeting_id, &questions)
    })
}

#[tauri::command]
pub fn get_settings(db: State<Database>) -> Result<store::Settings> {
    with(&db, |c| store::settings(c))
}

#[tauri::command]
pub fn set_report_folder(db: State<Database>, folder: Option<String>) -> Result<store::Settings> {
    with(&db, |c| store::set_report_folder(c, folder.as_deref()))
}

#[tauri::command]
pub fn set_early_meetings(db: State<Database>, on: bool) -> Result<store::Settings> {
    with(&db, |c| store::set_early_meetings(c, on))
}

#[tauri::command]
pub fn set_appearance(db: State<Database>, appearance: String) -> Result<store::Settings> {
    with(&db, |c| store::set_appearance(c, &appearance))
}

#[tauri::command]
pub fn set_signals_offered(db: State<Database>, on: bool) -> Result<store::Settings> {
    with(&db, |c| store::set_signals_offered(c, on))
}

/// Asks for the report folder with the system's folder picker. Cancelling
/// leaves the settings as they were.
#[tauri::command]
pub async fn choose_report_folder(
    app: AppHandle,
    db: State<'_, Database>,
) -> Result<store::Settings> {
    let picked = app
        .dialog()
        .file()
        .set_title("Where should Waystone write your reports?")
        .blocking_pick_folder();
    match picked.map(|p| p.into_path()) {
        Some(Ok(path)) => with(&db, |c| {
            store::set_report_folder(c, Some(&path.to_string_lossy()))
        }),
        Some(Err(_)) => Err("That folder can't be used.".into()),
        None => with(&db, |c| store::settings(c)),
    }
}

#[tauri::command]
pub fn list_reports(db: State<Database>) -> Result<Vec<store::ReportCopy>> {
    with(&db, |c| store::report_copies(c))
}

/// Keeps a finished meeting's report and writes it to the report folder
/// (ADR-0002). A report already kept is never replaced.
#[tauri::command]
pub fn save_report(
    db: State<Database>,
    meeting_id: String,
    file_name: String,
    markdown: String,
) -> Result<reports::ReportWrite> {
    with(&db, |c| {
        let kept = store::keep_report(c, &meeting_id, &file_name, &markdown)?;
        let folder = store::settings(c)?.report_folder;
        Ok(reports::write_out(
            folder.as_deref(),
            &kept.file_name,
            &kept.markdown,
        ))
    })
}

/// Writes a report out again from Waystone's copy, beside any file already there.
#[tauri::command]
pub fn write_report_again(db: State<Database>, meeting_id: String) -> Result<reports::ReportWrite> {
    with(&db, |c| {
        let kept = store::report_copy(c, &meeting_id)?
            .ok_or("There is no report for that meeting yet.")?;
        let folder = store::settings(c)?.report_folder;
        Ok(reports::write_out(
            folder.as_deref(),
            &kept.file_name,
            &kept.markdown,
        ))
    })
}

/// The Back up button (ADR-0001): asks where to save, then writes a zip of
/// the database and every report. Returns where it went; none if cancelled.
#[tauri::command]
pub async fn back_up(
    app: AppHandle,
    db: State<'_, Database>,
    today: String,
) -> Result<Option<String>> {
    crate::dev::refuse_in_scratch()?; // DEV-TOOLS (ADR-0022): temporary.
    let picked = app
        .dialog()
        .file()
        .set_title("Save a backup of everything")
        .set_file_name(format!("Waystone backup {today}.zip"))
        .add_filter("Zip", &["zip"])
        .blocking_save_file();
    let Some(path) = picked.map(|p| p.into_path()) else {
        return Ok(None);
    };
    let path = path.map_err(|_| "That place can't be used.".to_string())?;
    with(&db, |c| {
        let copies = store::report_copies(c)?
            .into_iter()
            .map(|r| (r.file_name, r.markdown))
            .collect::<Vec<_>>();
        backup::zip_everything(c, &copies, &path)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
}

/// Opens the folder holding the database and its backups in the system's
/// file manager (ADR-0001).
#[tauri::command]
pub fn open_data_folder(db: State<Database>) -> Result<()> {
    let folder = db.path.parent().ok_or("The data folder can't be found.")?;
    #[cfg(target_os = "linux")]
    let program = "xdg-open";
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(target_os = "windows")]
    let program = "explorer";
    std::process::Command::new(program)
        .arg(folder)
        .spawn()
        .map(|_| ())
        .map_err(|e| {
            format!(
                "The folder couldn't be opened ({e}). It is {}",
                folder.display()
            )
        })
}
