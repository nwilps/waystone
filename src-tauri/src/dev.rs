//! DEV-TOOLS (ADR-0022): temporary tools for trying the meetings out, to be
//! deleted once the onboarding has had its dry runs. Everything they need on
//! the Rust side is in this file; ADR-0022 lists every other line to remove.
//!
//! - **Dev mode** is on only in a debug build started with `WAYSTONE_DEV=1`
//!   (`npm run app:dev`). A release build can never turn it on: the check is
//!   `cfg!(debug_assertions)`, a constant there. Every command below except
//!   `dev_status` refuses when it is off.
//! - **Reset the current meeting** removes the open (or else the newest)
//!   meeting and everything written since it started; **Wipe everything**
//!   empties the database back to a fresh install. Both copy the database
//!   aside first, and both bypass the append-only triggers on purpose, inside
//!   one transaction that is refused if it would leave a dangling reference.
//! - **A scratch run** swaps the open database for an in-memory copy (or an
//!   empty one), so the flow map's "Jump here" can open any step without
//!   touching real data. No second file is ever written.

use crate::store::{self, Result};
use crate::{backup, database, reports, Database};
use rusqlite::config::DbConfig;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

/// The environment variable `npm run app:dev` sets.
pub const ENV: &str = "WAYSTONE_DEV";

/// Dev mode: a debug build, started with `WAYSTONE_DEV=1`.
pub fn allowed_when(debug_build: bool, env: Option<&str>) -> bool {
    debug_build && env == Some("1")
}

pub fn enabled() -> bool {
    allowed_when(cfg!(debug_assertions), std::env::var(ENV).ok().as_deref())
}

pub fn require(on: bool) -> Result<()> {
    if on {
        Ok(())
    } else {
        Err("The dev tools are off. They only run with npm run app:dev.".into())
    }
}

// ---------------------------------------------------------------- the scratch run

/// The real database while a scratch run has the commands' connection.
static REAL: Mutex<Option<Connection>> = Mutex::new(None);

pub fn in_scratch() -> bool {
    REAL.lock().map(|r| r.is_some()).unwrap_or(false)
}

/// For commands that touch files outside the database (restore, the zip):
/// during a scratch run they would act on the scratch copy, so they wait.
pub fn refuse_in_scratch() -> Result<()> {
    if in_scratch() {
        Err("Leave the scratch run first.".into())
    } else {
        Ok(())
    }
}

/// A scratch database in memory: a copy of the one at `path`, or empty (a
/// fresh install). Its report folder is forgotten, so a meeting finished in
/// it writes no file.
pub fn scratch_database(path: &Path, copy: bool) -> Result<Connection> {
    let fail = |e: rusqlite::Error| format!("The scratch copy couldn't be made ({e}).");
    let mut scratch = Connection::open_in_memory().map_err(fail)?;
    database::configure(&scratch).map_err(fail)?;
    database::migrate(&mut scratch).map_err(fail)?;
    if copy {
        scratch
            .pragma_update(None, "foreign_keys", "OFF")
            .map_err(fail)?;
        // The fresh copy's own rows (the Tasks area) give way to the real ones.
        scratch
            .set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_TRIGGER, false)
            .map_err(fail)?;
        scratch
            .execute("ATTACH DATABASE ?1 AS real", [path.to_string_lossy()])
            .map_err(fail)?;
        for table in tables(&scratch)? {
            if table == "schema_migrations" {
                continue;
            }
            scratch
                .execute_batch(&format!(
                    "DELETE FROM main.{table}; INSERT INTO main.{table} SELECT * FROM real.{table};"
                ))
                .map_err(fail)?;
        }
        scratch
            .execute_batch("DETACH DATABASE real")
            .map_err(fail)?;
        scratch
            .set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_TRIGGER, true)
            .map_err(fail)?;
        scratch
            .pragma_update(None, "foreign_keys", "ON")
            .map_err(fail)?;
    }
    scratch
        .execute("DELETE FROM settings WHERE key = 'report_folder'", [])
        .map_err(fail)?;
    Ok(scratch)
}

fn tables(connection: &Connection) -> Result<Vec<String>> {
    let mut statement = connection
        .prepare("SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .map_err(|e| e.to_string())?;
    let names = statement
        .query_map([], |row| row.get(0))
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<String>>>()
        .map_err(|e| e.to_string())?;
    Ok(names)
}

// ---------------------------------------------------------------- reset and wipe

/// Every table holding what the user did, children before parents, with the
/// column saying when a row was written, and whether it names its meeting.
/// `this_device` and `schema_migrations` are kept; a test checks that every
/// other table is listed here.
const TABLES: &[(&str, &str, bool)] = &[
    ("reports", "written_at", true),
    ("felt_scores", "entered_at", true),
    ("question_draws", "drawn_at", true),
    ("meeting_steps", "reached_at", true),
    ("meeting_answers", "created_at", true),
    ("memories", "created_at", true),
    ("memory_spots", "drawn_at", true),
    ("focus_choices", "recorded_at", true),
    ("task_versions", "recorded_at", true),
    ("tasks", "created_at", true),
    ("check_ins", "logged_at", false),
    ("signal_ratings", "logged_at", false),
    ("goal_versions", "recorded_at", true),
    ("goals", "created_at", false),
    ("signal_versions", "recorded_at", true),
    ("signals", "created_at", false),
    ("trajectory_versions", "recorded_at", true),
    ("trajectory_items", "created_at", false),
    ("category_versions", "recorded_at", true),
    ("categories", "created_at", false),
    ("meeting_skips", "skipped_at", false),
    ("profile_entries", "recorded_at", false),
    ("drafts", "updated_at", false),
    ("settings", "updated_at", false),
    ("meetings", "started_at", false),
];
#[cfg(test)]
const KEPT: &[&str] = &["this_device", "schema_migrations"];

/// The meeting a reset would remove: the open one, or else the newest.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ResetTarget {
    pub meeting: store::Meeting,
    /// The onboarding (the first yearly meeting): resetting it is a fresh install.
    pub onboarding: bool,
}

pub fn reset_target(connection: &Connection) -> Result<Option<ResetTarget>> {
    let all = store::meetings(connection)?;
    let first_yearly = all
        .iter()
        .find(|m| m.kind == "yearly")
        .map(|m| m.id.clone());
    let target = all.into_iter().max_by(|a, b| {
        (a.finished_at.is_none(), &a.started_at, &a.id).cmp(&(
            b.finished_at.is_none(),
            &b.started_at,
            &b.id,
        ))
    });
    Ok(target.map(|meeting| ResetTarget {
        onboarding: first_yearly.as_deref() == Some(meeting.id.as_str()),
        meeting,
    }))
}

/// What came of a reset or a wipe.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    /// A plain sentence for the user.
    pub said: String,
    /// The copy made first, in the backups folder.
    pub backup: Option<String>,
    pub rows_removed: usize,
}

/// Removes every row written at or after `since`, and every row naming
/// `meeting`, in one transaction with the append-only triggers switched off
/// for this connection. `settings` go too when `with_settings`. If anything
/// left behind would point at a removed row, nothing is removed.
fn remove_since(
    connection: &mut Connection,
    since: &str,
    meeting: Option<&str>,
    with_settings: bool,
) -> Result<usize> {
    let fail = |e: rusqlite::Error| format!("Nothing was removed ({e}).");
    connection
        .set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_TRIGGER, false)
        .map_err(fail)?;
    let removed = (|| -> Result<usize> {
        let transaction = connection.transaction().map_err(fail)?;
        let mut removed = 0;
        for &(table, at, linked) in TABLES {
            if table == "settings" && !with_settings {
                continue;
            }
            // `?2` is always bound, so it is always named.
            let column = match (table, linked) {
                ("meetings", _) => "id",
                (_, true) => "meeting_id",
                _ => "NULL",
            };
            let sql = format!(
                "DELETE FROM {table} WHERE {at} >= ?1 OR ({column} IS ?2 AND ?2 IS NOT NULL)"
            );
            removed += transaction
                .execute(&sql, params![since, meeting])
                .map_err(fail)?;
        }
        let dangling: Option<String> = transaction
            .query_row(
                "SELECT \"table\" FROM pragma_foreign_key_check LIMIT 1",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(fail)?;
        if let Some(table) = dangling {
            return Err(format!(
                "Nothing was removed: rows in {table} would point at removed ones."
            ));
        }
        transaction.commit().map_err(fail)?;
        Ok(removed)
    })();
    let restored = connection
        .set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_TRIGGER, true)
        .map_err(|e| {
            format!(
                "The database's safeguards couldn't be switched back on ({e}). Restart Waystone."
            )
        });
    let removed = removed?;
    restored?;
    // Emptying everything takes the Tasks area too: it is Waystone's own, so it comes back.
    store::ensure_tasks_area(connection)?;
    Ok(removed)
}

/// Removes the open (or newest) meeting and everything written since it
/// started. For the onboarding, everything: the app is a fresh install again.
/// Local settings stay unless it is the onboarding.
pub fn reset_current_meeting(connection: &mut Connection) -> Result<(ResetTarget, usize)> {
    let target = reset_target(connection)?.ok_or("There is no meeting to reset.")?;
    let since = if target.onboarding {
        String::new()
    } else {
        target.meeting.started_at.clone()
    };
    let removed = remove_since(
        connection,
        &since,
        Some(&target.meeting.id),
        target.onboarding,
    )?;
    Ok((target, removed))
}

/// Empties every table but `this_device` and `schema_migrations`.
pub fn wipe_everything(connection: &mut Connection) -> Result<usize> {
    remove_since(connection, "", None, true)
}

// ---------------------------------------------------------------- commands

fn locked<T>(db: &State<Database>, f: impl FnOnce(&mut Connection) -> Result<T>) -> Result<T> {
    require(enabled())?;
    let mut connection = db
        .connection
        .lock()
        .map_err(|_| "The database is unavailable.".to_string())?;
    f(&mut connection)
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DevStatus {
    pub enabled: bool,
    pub scratch: bool,
    /// What "Reset the current meeting" would remove, if anything.
    pub reset_target: Option<ResetTarget>,
}

/// Whether dev mode is on. The only dev command that answers when it is off.
#[tauri::command]
pub fn dev_status(db: State<Database>) -> Result<DevStatus> {
    if !enabled() {
        return Ok(DevStatus {
            enabled: false,
            scratch: false,
            reset_target: None,
        });
    }
    locked(&db, |c| {
        Ok(DevStatus {
            enabled: true,
            scratch: in_scratch(),
            reset_target: reset_target(c)?,
        })
    })
}

fn backed_up(db: &State<Database>, connection: &Connection) -> Result<String> {
    let path = backup::before_restore(connection, &backup::folder_for(&db.path))?;
    Ok(path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default())
}

#[tauri::command]
pub fn dev_reset_current_meeting(db: State<Database>) -> Result<Outcome> {
    locked(&db, |c| {
        refuse_in_scratch()?;
        let backup = backed_up(&db, c)?;
        let (target, rows_removed) = reset_current_meeting(c)?;
        let what = if target.onboarding {
            "The first meeting is gone, and Waystone is as it was when installed.".to_string()
        } else {
            format!(
                "The {} meeting is gone, with everything written since it started.",
                target.meeting.kind
            )
        };
        Ok(Outcome {
            said: format!("{what} Report files already in your reports folder were left alone."),
            backup: Some(backup),
            rows_removed,
        })
    })
}

#[tauri::command]
pub fn dev_wipe_everything(db: State<Database>) -> Result<Outcome> {
    locked(&db, |c| {
        refuse_in_scratch()?;
        let backup = backed_up(&db, c)?;
        let rows_removed = wipe_everything(c)?;
        Ok(Outcome {
            said: "Everything is gone, and Waystone is as it was when installed. Report files and backups were left alone.".into(),
            backup: Some(backup),
            rows_removed,
        })
    })
}

/// Starts a scratch run: a copy of the data in memory, or an empty one.
#[tauri::command]
pub fn dev_begin_scratch(db: State<Database>, copy: bool) -> Result<()> {
    locked(&db, |c| {
        let mut real = REAL
            .lock()
            .map_err(|_| "The database is unavailable.".to_string())?;
        let scratch = scratch_database(&db.path, copy)?;
        let previous = std::mem::replace(c, scratch);
        // Already in one: the scratch copy is simply replaced.
        if real.is_none() {
            *real = Some(previous);
        }
        Ok(())
    })
}

/// Ends a scratch run: the real database is back, and the scratch one is gone.
#[tauri::command]
pub fn dev_end_scratch(db: State<Database>) -> Result<()> {
    locked(&db, |c| {
        let mut real = REAL
            .lock()
            .map_err(|_| "The database is unavailable.".to_string())?;
        if let Some(connection) = real.take() {
            *c = connection;
        }
        Ok(())
    })
}

/// Saves the flow map as Markdown where the user picks, never over a file.
#[tauri::command]
pub async fn dev_save_flow_map(app: AppHandle, markdown: String) -> Result<Option<String>> {
    require(enabled())?;
    let picked = app
        .dialog()
        .file()
        .set_title("Save the flow map")
        .set_file_name("Waystone flow map.md")
        .add_filter("Markdown", &["md"])
        .blocking_save_file();
    let Some(path) = picked.map(|p| p.into_path()) else {
        return Ok(None);
    };
    let path = path.map_err(|_| "That place can't be used.".to_string())?;
    let folder = path.parent().ok_or("That isn't a file in a folder.")?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or("That isn't a file name.")?;
    let name = if name.ends_with(".md") {
        name
    } else {
        format!("{name}.md")
    };
    let path = folder.join(reports::free_name(folder, &name));
    reports::write_safely(&path, markdown.as_bytes())?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::*;
    use serde_json::json;

    fn fresh() -> Connection {
        let mut connection = Connection::open_in_memory().unwrap();
        database::configure(&connection).unwrap();
        database::migrate(&mut connection).unwrap();
        connection
    }

    fn change(day: &str, meeting: Option<&str>) -> Change {
        Change {
            effective_on: day.into(),
            retired: false,
            reason: meeting.map(|_| "Set at the meeting.".into()),
            meeting_id: meeting.map(String::from),
        }
    }

    /// Every table's rows, as text, for comparing whole databases.
    fn snapshot(connection: &Connection) -> Vec<(String, Vec<String>)> {
        tables(connection)
            .unwrap()
            .into_iter()
            .filter(|t| t != "schema_migrations")
            .map(|t| {
                let mut statement = connection
                    .prepare(&format!("SELECT * FROM {t} ORDER BY 1"))
                    .unwrap();
                let width = statement.column_count();
                let rows = statement
                    .query_map([], |row| {
                        Ok((0..width)
                            .map(|i| format!("{:?}", row.get_ref(i).unwrap()))
                            .collect::<Vec<_>>()
                            .join("|"))
                    })
                    .unwrap()
                    .collect::<rusqlite::Result<Vec<_>>>()
                    .unwrap();
                (t, rows)
            })
            .collect()
    }

    fn count(connection: &Connection, table: &str) -> i64 {
        connection
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
            .unwrap()
    }

    /// An onboarding as the app writes it: profile, answers, a Memory, felt
    /// scores, an area, a goal (with no meeting named, as the onboarding
    /// saves them), a Signal, the trajectory, a planned task, a focus, a
    /// draft, a check-in after it, and its report.
    fn onboard(connection: &mut Connection) -> String {
        let meeting = begin_onboarding(connection, "2026-01-01", "2026-12-31")
            .unwrap()
            .meeting
            .unwrap()
            .id;
        reach_step(connection, &meeting, "profile").unwrap();
        set_profile(connection, "Sam", "1990-04-12").unwrap();
        set_faith(connection, "spiritual", None).unwrap();
        set_report_folder(connection, Some(&std::env::temp_dir().to_string_lossy())).unwrap();
        save_answer(
            connection,
            &meeting,
            "people",
            "Who mattered?",
            "Invented friends.",
        )
        .unwrap();
        add_memory(connection, &NewMemory::at(&meeting, "A walk by the river")).unwrap();
        enter_felt_score(
            connection,
            &NewFeltScore {
                meeting_id: meeting.clone(),
                scope: "overall".into(),
                category_id: None,
                goal_id: None,
                score: 70.0,
                note: None,
            },
        )
        .unwrap();
        let area = save_category_version(
            connection,
            &NewCategoryVersion {
                category_id: None,
                name: "Health".into(),
                level: "Core".into(),
                tasks_priority: None,
                change: change("2026-12-30", None),
            },
        )
        .unwrap();
        let goal = save_goal_version(
            connection,
            &NewGoalVersion {
                goal_id: None,
                category_id: area.id.clone(),
                name: "Walk".into(),
                priority: "High".into(),
                elevated: false,
                style: "frequency".into(),
                config: json!({ "style": "frequency", "per": "week", "times": 3 }),
                change: change("2027-01-01", None),
            },
        )
        .unwrap();
        save_signal_version(
            connection,
            &NewSignalVersion {
                signal_id: None,
                name: "Sleep".into(),
                change: change("2027-01-01", None),
            },
        )
        .unwrap();
        save_trajectory_version(
            connection,
            &NewTrajectoryVersion {
                item_id: None,
                kind: "vision".into(),
                category_id: None,
                stage: None,
                text: "A calm, strong life.".into(),
                position: 0,
                change: change("2026-12-30", None),
            },
        )
        .unwrap();
        save_task_version(
            connection,
            &NewTaskVersion {
                task_id: None,
                title: "Buy shoes".into(),
                category_id: area.id.clone(),
                priority: "Medium".into(),
                quarter: "2027-Q1".into(),
                due_on: None,
                status: "open".into(),
                done_on: None,
                reason: None,
                meeting_id: None,
                added_on: Some("2026-12-30".into()),
                planned_at: Some(meeting.clone()),
            },
        )
        .unwrap();
        choose_focus(connection, "2027-Q1", Some(&area.id), &None, Some(&meeting)).unwrap();
        save_draft(connection, "onboarding:vision", Some("half a thought")).unwrap();
        finish_with_report(connection, &meeting, "2026.md", "# 2026").unwrap();
        log_check_in(connection, &goal.id, "2027-01-04", &json!({ "count": 1 })).unwrap();
        meeting
    }

    #[test]
    fn is_on_only_in_a_debug_build_started_for_it() {
        assert!(allowed_when(true, Some("1")));
        assert!(!allowed_when(false, Some("1")));
        assert!(!allowed_when(true, None));
        assert!(!allowed_when(true, Some("0")));
        assert!(!allowed_when(true, Some("yes")));
    }

    #[test]
    fn refuses_when_dev_mode_is_off() {
        let error = require(false).unwrap_err();
        assert!(error.contains("npm run app:dev"));
        assert!(require(true).is_ok());
        // The tests are not started with WAYSTONE_DEV=1.
        if std::env::var(ENV).is_err() {
            assert!(!enabled());
        }
    }

    #[test]
    fn lists_every_table_but_the_two_it_keeps() {
        let connection = fresh();
        let mut listed = TABLES
            .iter()
            .map(|(t, _, _)| t.to_string())
            .chain(KEPT.iter().map(|t| t.to_string()))
            .collect::<Vec<_>>();
        listed.sort();
        assert_eq!(listed, tables(&connection).unwrap());
    }

    #[test]
    fn resetting_the_onboarding_is_a_fresh_install() {
        let mut connection = fresh();
        let before = snapshot(&connection);
        let meeting = onboard(&mut connection);
        let (target, removed) = reset_current_meeting(&mut connection).unwrap();
        assert!(target.onboarding);
        assert_eq!(target.meeting.id, meeting);
        assert!(removed > 15);
        assert_eq!(snapshot(&connection), before);
        assert!(onboarding(&connection).unwrap().meeting.is_none());
        assert_eq!(settings(&connection).unwrap(), Settings::default());
        // The safeguards are back on.
        connection
            .execute_batch(
                "INSERT INTO categories (id, created_at, device_id) VALUES ('c', 't', 'd');",
            )
            .unwrap();
        assert!(connection.execute("DELETE FROM categories", []).is_err());
    }

    #[test]
    fn resetting_a_meeting_puts_back_the_state_before_it() {
        let mut connection = fresh();
        onboard(&mut connection);
        let before = snapshot(&connection);
        let state = begin_meeting(&connection, "quarterly", "2027-01-01", "2027-03-31").unwrap();
        let id = state.meeting.id;
        reach_step(&connection, &id, "opening").unwrap();
        save_question_draw(
            &mut connection,
            &id,
            &[DrawnQuestion {
                bucket: "time".into(),
                prompt: "Where did the time go?".into(),
            }],
        )
        .unwrap();
        save_answer(
            &connection,
            &id,
            "time",
            "Where did the time go?",
            "Here and there.",
        )
        .unwrap();
        add_memory(&connection, &NewMemory::at(&id, "A quiet Sunday")).unwrap();
        enter_felt_score(
            &connection,
            &NewFeltScore {
                meeting_id: id.clone(),
                scope: "overall".into(),
                category_id: None,
                goal_id: None,
                score: 60.0,
                note: None,
            },
        )
        .unwrap();
        let area = categories(&connection).unwrap()[0].id.clone();
        save_category_version(
            &mut connection,
            &NewCategoryVersion {
                category_id: Some(area.clone()),
                name: "Health and rest".into(),
                level: "Core".into(),
                tasks_priority: None,
                change: change("2027-04-01", Some(&id)),
            },
        )
        .unwrap();
        save_category_version(
            &mut connection,
            &NewCategoryVersion {
                category_id: None,
                name: "Craft".into(),
                level: "Light".into(),
                tasks_priority: None,
                change: change("2027-04-01", Some(&id)),
            },
        )
        .unwrap();
        finish_with_report(&mut connection, &id, "Q1 2027.md", "# Q1").unwrap();
        let (target, _) = reset_current_meeting(&mut connection).unwrap();
        assert!(!target.onboarding);
        assert_eq!(target.meeting.id, id);
        assert_eq!(snapshot(&connection), before);
        // And again: the onboarding is next, then nothing.
        assert!(reset_current_meeting(&mut connection).unwrap().0.onboarding);
        assert!(reset_current_meeting(&mut connection).is_err());
    }

    #[test]
    fn resets_an_unfinished_meeting_first() {
        let mut connection = fresh();
        onboard(&mut connection);
        let open = begin_meeting(&connection, "quarterly", "2027-01-01", "2027-03-31").unwrap();
        assert_eq!(
            reset_target(&connection).unwrap().unwrap().meeting.id,
            open.meeting.id
        );
    }

    #[test]
    fn refuses_a_reset_that_would_leave_a_dangling_reference() {
        let mut connection = fresh();
        onboard(&mut connection);
        begin_meeting(&connection, "quarterly", "2027-01-01", "2027-03-31").unwrap();
        // A row dated before the meeting that names something made after it:
        // only a clock gone wrong does this, and nothing is removed.
        let area = save_category_version(
            &mut connection,
            &NewCategoryVersion {
                category_id: None,
                name: "Later".into(),
                level: "Light".into(),
                tasks_priority: None,
                change: change("2027-01-01", None),
            },
        )
        .unwrap();
        connection.execute(
            "INSERT INTO focus_choices (quarter, category_id, recorded_at, device_id) VALUES ('2027-Q2', ?1, '2000-01-01T00:00:00.000Z', 'd')",
            [&area.id],
        ).unwrap();
        let before = snapshot(&connection);
        let error = reset_current_meeting(&mut connection).unwrap_err();
        assert!(error.contains("Nothing was removed"));
        assert_eq!(snapshot(&connection), before);
    }

    #[test]
    fn wiping_empties_the_database_but_keeps_its_schema() {
        let mut connection = fresh();
        let before = snapshot(&connection);
        onboard(&mut connection);
        begin_meeting(&connection, "quarterly", "2027-01-01", "2027-03-31").unwrap();
        wipe_everything(&mut connection).unwrap();
        assert_eq!(snapshot(&connection), before);
        // Everything but the Tasks area, which is part of every database (ADR-0038).
        for (table, _, _) in TABLES {
            let kept = i64::from(matches!(*table, "categories" | "category_versions"));
            assert_eq!(count(&connection, table), kept, "{table}");
        }
        assert_eq!(count(&connection, "this_device"), 1);
        let newest = database::MIGRATIONS.last().unwrap().0;
        assert_eq!(database::schema_version(&connection).unwrap(), newest);
        // Usable again from the start.
        assert!(begin_onboarding(&connection, "2026-01-01", "2026-12-31")
            .unwrap()
            .meeting
            .is_some());
    }

    #[test]
    fn a_scratch_copy_leaves_the_real_file_alone() {
        let folder =
            std::env::temp_dir().join(format!("waystone-dev-scratch-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        let path = folder.join(database::FILE_NAME);
        let mut real = database::open(&path).unwrap().connection;
        onboard(&mut real);
        let before = snapshot(&real);
        let mut scratch = scratch_database(&path, true).unwrap();
        // The copy holds the data, without the report folder.
        assert_eq!(profile(&scratch).unwrap().name.as_deref(), Some("Sam"));
        assert_eq!(settings(&scratch).unwrap().report_folder, None);
        assert_eq!(count(&scratch, "goals"), 1);
        // Changing and even wiping it changes nothing real.
        begin_meeting(&scratch, "quarterly", "2027-01-01", "2027-03-31").unwrap();
        wipe_everything(&mut scratch).unwrap();
        assert_eq!(snapshot(&real), before);
        let empty = scratch_database(&path, false).unwrap();
        assert!(onboarding(&empty).unwrap().meeting.is_none());
        drop(real);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
