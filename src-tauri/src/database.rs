//! The database: one SQLite file in the app-data folder (ADR-0001, ADR-0003).
//!
//! The schema is a numbered list of migrations, plain SQL in `migrations/`.
//! Each is applied once, in its own transaction, and recorded in
//! `schema_migrations`; `PRAGMA user_version` carries the same number so that
//! any SQLite tool can tell which schema a file has. The same SQL files are
//! tested from TypeScript (`test/db/migrations.test.ts`).

use crate::backup;
use rusqlite::{params, Connection};
use std::path::{Path, PathBuf};

/// The database's file name inside the app-data folder.
pub const FILE_NAME: &str = "waystone.sqlite3";

/// Every migration, in order. A migration is never edited once it has shipped:
/// a change to the schema is a new migration.
pub const MIGRATIONS: &[(i64, &str, &str)] = &[
    (1, "initial", include_str!("../migrations/0001_initial.sql")),
    (
        2,
        "onboarding_and_dashboard",
        include_str!("../migrations/0002_onboarding_and_dashboard.sql"),
    ),
    (
        3,
        "meetings_and_reports",
        include_str!("../migrations/0003_meetings_and_reports.sql"),
    ),
    (
        4,
        "meeting_skips",
        include_str!("../migrations/0004_meeting_skips.sql"),
    ),
    (
        5,
        "faith_preference",
        include_str!("../migrations/0005_faith_preference.sql"),
    ),
    (
        6,
        "memories",
        include_str!("../migrations/0006_memories.sql"),
    ),
    (
        7,
        "trajectory_areas_and_stages",
        include_str!("../migrations/0007_trajectory_areas_and_stages.sql"),
    ),
    (
        8,
        "signals_retire_without_a_reason",
        include_str!("../migrations/0008_signals_retire_without_a_reason.sql"),
    ),
    (
        9,
        "tasks_area_and_memories_in_settings",
        include_str!("../migrations/0009_tasks_area_and_memories_in_settings.sql"),
    ),
    (
        10,
        "first_meeting_first_quarter",
        include_str!("../migrations/0010_first_meeting_first_quarter.sql"),
    ),
];

/// The folder Waystone's data lived in before its identifier became
/// `com.waystone.app` (ADR-0038): a sibling of the folder it lives in now.
pub const OLD_FOLDER: &str = "com.nwilps.waystone";

/// Where the data is: `folder`, after carrying everything over from
/// `old_folder` the first time, when only the old one holds a database. Each
/// thing is moved, never copied, and nothing already in `folder` is
/// replaced. If the move can't be finished, the old folder is used as it
/// is, so no one ever opens Waystone to an empty database while their data
/// sits beside it.
pub fn carry_over(old_folder: &Path, folder: &Path) -> PathBuf {
    if folder.join(FILE_NAME).exists() || !old_folder.join(FILE_NAME).exists() {
        return folder.to_path_buf();
    }
    let moved = (|| -> std::io::Result<()> {
        std::fs::create_dir_all(folder)?;
        for entry in std::fs::read_dir(old_folder)? {
            let entry = entry?;
            let to = folder.join(entry.file_name());
            if !to.exists() {
                std::fs::rename(entry.path(), to)?;
            }
        }
        Ok(())
    })();
    match moved {
        Ok(()) if folder.join(FILE_NAME).exists() => folder.to_path_buf(),
        outcome => {
            eprintln!("Waystone: the data couldn't be moved to its new folder ({outcome:?}); using the old one.");
            if folder.join(FILE_NAME).exists() {
                folder.to_path_buf()
            } else {
                old_folder.to_path_buf()
            }
        }
    }
}

/// An open database, and what went wrong with its automatic backup, if
/// anything did. A backup that fails never stops Waystone opening: the
/// problem is logged and shown quietly instead (ADR-0014).
pub struct Opened {
    pub connection: Connection,
    pub backup_problem: Option<String>,
}

/// Opens (or creates) the database at `path` and brings it up to date. A
/// database that holds data is copied aside before a migration changes it, and
/// once a day (ADR-0014). If a copy can't be made (a full disk, a backups
/// folder that can't be written), the database still opens and the problem
/// comes back with it.
pub fn open(path: &Path) -> Result<Opened, Box<dyn std::error::Error>> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let mut connection = Connection::open(path)?;
    // WAL keeps a reader from blocking the writer and survives a crash
    // mid-write; foreign keys are off in SQLite unless asked for, per connection.
    connection.pragma_update(None, "journal_mode", "WAL")?;
    configure(&connection)?;
    let backups = backup::folder_for(path);
    let current = schema_version_or_zero(&connection)?;
    let mut problems = Vec::new();
    if let Some(&(next, _, _)) = MIGRATIONS.iter().find(|(version, _, _)| *version > current) {
        if current > 0 {
            // Each migration runs in its own transaction, so going ahead
            // without the copy can't leave the database half changed.
            if let Err(problem) = backup::before_update(&connection, &backups, next) {
                problems.push(problem);
            }
        }
    }
    migrate(&mut connection)?;
    if let Err(problem) = backup::daily(&connection, &backups) {
        problems.push(problem);
    }
    let backup_problem = (!problems.is_empty()).then(|| problems.join(" "));
    if let Some(problem) = &backup_problem {
        eprintln!("Waystone: the automatic backup failed: {problem}");
    }
    Ok(Opened {
        connection,
        backup_problem,
    })
}

/// Settings every connection needs.
pub fn configure(connection: &Connection) -> rusqlite::Result<()> {
    connection.pragma_update(None, "foreign_keys", "ON")?;
    connection.pragma_update(None, "synchronous", "NORMAL")?;
    Ok(())
}

/// Applies every migration newer than the database. Returns the schema version.
pub fn migrate(connection: &mut Connection) -> rusqlite::Result<i64> {
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
           version INTEGER PRIMARY KEY,
           name TEXT NOT NULL,
           applied_at TEXT NOT NULL
         ) STRICT;",
    )?;
    let mut current = schema_version(connection)?;
    for &(version, name, sql) in MIGRATIONS {
        if version <= current {
            continue;
        }
        let transaction = connection.transaction()?;
        transaction.execute_batch(sql)?;
        transaction.execute(
            "INSERT INTO schema_migrations (version, name, applied_at)
             VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
            params![version, name],
        )?;
        transaction.pragma_update(None, "user_version", version)?;
        transaction.commit()?;
        current = version;
    }
    Ok(current)
}

/// The schema version of a database that may not have `schema_migrations` yet.
fn schema_version_or_zero(connection: &Connection) -> rusqlite::Result<i64> {
    connection.query_row("PRAGMA user_version", [], |row| row.get(0))
}

/// The newest migration applied, or 0 for an empty database.
pub fn schema_version(connection: &Connection) -> rusqlite::Result<i64> {
    connection.query_row(
        "SELECT coalesce(max(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fresh() -> Connection {
        let mut connection = Connection::open_in_memory().unwrap();
        configure(&connection).unwrap();
        migrate(&mut connection).unwrap();
        connection
    }

    #[test]
    fn migrates_to_the_newest_version_once() {
        let mut connection = fresh();
        let newest = MIGRATIONS.last().unwrap().0;
        assert_eq!(schema_version(&connection).unwrap(), newest);
        assert_eq!(migrate(&mut connection).unwrap(), newest);
        let user_version: i64 = connection
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(user_version, newest);
    }

    #[test]
    fn gives_the_database_a_device_id() {
        let connection = fresh();
        let id: String = connection
            .query_row("SELECT id FROM this_device", [], |row| row.get(0))
            .unwrap();
        assert_eq!(id.len(), 32);
    }

    #[test]
    fn refuses_to_edit_a_check_in() {
        let connection = fresh();
        connection
            .execute_batch(
                "INSERT INTO categories (id, created_at, device_id) VALUES ('c', 't', 'd');
                 INSERT INTO goals (id, created_at, device_id) VALUES ('g', 't', 'd');
                 INSERT INTO check_ins (id, goal_id, day, value, logged_at, device_id)
                 VALUES ('x', 'g', '2027-01-04', '{\"count\":1}', 't', 'd');",
            )
            .unwrap();
        let edit = connection.execute("UPDATE check_ins SET value = '{\"count\":2}'", []);
        assert!(edit.is_err());
    }

    #[test]
    fn carries_the_data_over_from_the_old_folder_once() {
        let root =
            std::env::temp_dir().join(format!("waystone-test-carry-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (old, new) = (root.join(OLD_FOLDER), root.join("com.waystone.app"));
        // Nothing anywhere: the new folder, as it is.
        assert_eq!(carry_over(&old, &new), new);
        assert!(!new.exists());
        // The old folder's database and backups move across.
        let device: String = open(&old.join(FILE_NAME))
            .unwrap()
            .connection
            .query_row("SELECT id FROM this_device", [], |row| row.get(0))
            .unwrap();
        std::fs::create_dir_all(new.join("EBWebView")).unwrap();
        assert_eq!(carry_over(&old, &new), new);
        assert!(!old.join(FILE_NAME).exists());
        assert!(new.join(backup::FOLDER).is_dir());
        let moved: String = open(&new.join(FILE_NAME))
            .unwrap()
            .connection
            .query_row("SELECT id FROM this_device", [], |row| row.get(0))
            .unwrap();
        assert_eq!(moved, device);
        // Once the new folder holds a database, the old one is never looked at.
        std::fs::write(old.join(FILE_NAME), "not a database").unwrap();
        assert_eq!(carry_over(&old, &new), new);
        assert!(old.join(FILE_NAME).exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn opens_a_file_and_reopens_it() {
        let folder = std::env::temp_dir().join(format!("waystone-test-{}", std::process::id()));
        let path = folder.join(FILE_NAME);
        let first: String = open(&path)
            .unwrap()
            .connection
            .query_row("SELECT id FROM this_device", [], |row| row.get(0))
            .unwrap();
        let second: String = open(&path)
            .unwrap()
            .connection
            .query_row("SELECT id FROM this_device", [], |row| row.get(0))
            .unwrap();
        assert_eq!(first, second);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn moves_the_first_meetings_tasks_to_its_first_quarter_when_an_old_file_opens() {
        // A file as 0.1.4 left it (ADR-0039): January 1st, 2027 is a Friday,
        // so the first meeting's task was filed in the old year's Q4.
        let folder =
            std::env::temp_dir().join(format!("waystone-test-quarter-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        let path = folder.join(FILE_NAME);
        let old = Connection::open(&path).unwrap();
        configure(&old).unwrap();
        old.execute_batch(
            "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL) STRICT;",
        )
        .unwrap();
        for &(version, name, sql) in MIGRATIONS.iter().filter(|(version, _, _)| *version < 10) {
            old.execute_batch(sql).unwrap();
            old.execute(
                "INSERT INTO schema_migrations VALUES (?1, ?2, 't')",
                params![version, name],
            )
            .unwrap();
            old.pragma_update(None, "user_version", version).unwrap();
        }
        old.execute_batch(
            "INSERT INTO meetings (id, kind, period_start, period_end, started_at, finished_at, device_id)
             VALUES ('m', 'yearly', '2026-01-01', '2026-12-31', '2026-12-30T10:00:00.000Z', '2026-12-31T10:00:00.000Z', 'd');
             INSERT INTO tasks (id, added_on, meeting_id, created_at, device_id)
             VALUES ('t', '2026-12-31', 'm', '2026-12-31T09:00:00.000Z', 'd');
             INSERT INTO task_versions (task_id, title, category_id, quarter, due_on, recorded_at, device_id)
             VALUES ('t', 'Book the trip', 'tasks', '2026-Q4', '2027-01-02', '2026-12-31T09:00:00.000Z', 'd');",
        )
        .unwrap();
        drop(old);
        // Opening it is all it takes, and opening it again adds nothing.
        for _ in 0..2 {
            let opened = open(&path).unwrap();
            assert!(opened.backup_problem.is_none());
            let tasks = crate::store::tasks(&opened.connection).unwrap();
            let versions = &tasks[0].versions;
            assert_eq!(versions.len(), 2);
            assert_eq!(versions[0].quarter, "2026-Q4");
            assert_eq!(versions[1].quarter, "2027-Q1");
            assert_eq!(versions[1].due_on.as_deref(), Some("2027-01-02"));
        }
        // The file was copied aside first, as it was.
        let kept_aside = backup::folder_for(&path).join("before-update-v10.sqlite3");
        let copy = Connection::open(kept_aside).unwrap();
        let kept: i64 = copy
            .query_row("SELECT count(*) FROM task_versions", [], |row| row.get(0))
            .unwrap();
        assert_eq!(kept, 1);
        // Closed before the folder goes: Windows won't delete an open file.
        drop(copy);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn opens_even_when_the_backup_cannot_be_made() {
        let folder =
            std::env::temp_dir().join(format!("waystone-test-nobackup-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        // A file where the backups folder should be: no copy can go in it,
        // whoever the tests run as.
        std::fs::write(folder.join(backup::FOLDER), "not a folder").unwrap();
        let path = folder.join(FILE_NAME);
        let opened = open(&path).unwrap();
        assert!(opened.backup_problem.is_some());
        let newest = MIGRATIONS.last().unwrap().0;
        assert_eq!(schema_version(&opened.connection).unwrap(), newest);
        drop(opened);
        // And again, with data in it: still opens, still says so.
        let again = open(&path).unwrap();
        assert!(again.backup_problem.is_some());
        // Closed before the folder goes: Windows won't delete an open file.
        drop(again);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_fresh_install_holds_nothing_but_its_own_device_id() {
        // What a first launch makes, through the same `open` the shell calls:
        // no example data, no dev data, nothing seeded but the device's ID
        // and Waystone's own Tasks area (ADR-0038).
        let folder =
            std::env::temp_dir().join(format!("waystone-test-fresh-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        let connection = open(&folder.join(FILE_NAME)).unwrap().connection;
        let tables: Vec<String> = connection
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        assert!(tables.len() > 10, "{tables:?}");
        for table in tables {
            let rows: i64 = connection
                .query_row(&format!("SELECT count(*) FROM \"{table}\""), [], |row| row.get(0))
                .unwrap();
            let expected = match table.as_str() {
                "this_device" => 1,
                "schema_migrations" => MIGRATIONS.len() as i64,
                "categories" | "category_versions" => 1,
                _ => 0,
            };
            assert_eq!(rows, expected, "{table}");
        }
        drop(connection);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
