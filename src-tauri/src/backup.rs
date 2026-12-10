//! Automatic backups (ADR-0014): a copy of the database at most once a day
//! when the app opens, and one before an update changes its structure. The
//! last 14 of each are kept, in `backups/` beside the database.
//!
//! Copies are made with `VACUUM INTO`, which writes a clean, consistent copy
//! from the open connection, write-ahead log included.

use rusqlite::Connection;
use serde::Serialize;
use std::path::{Path, PathBuf};

pub const FOLDER: &str = "backups";
pub const KEEP: usize = 14;
const DAILY: &str = "daily-";
const BEFORE_UPDATE: &str = "before-update-v";
const BEFORE_RESTORE: &str = "before-restore-";
const EXTENSION: &str = ".sqlite3";

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    pub file_name: String,
    /// 'daily', 'before-update' or 'before-restore'.
    pub kind: String,
    /// When the copy was made, as the file system says (UTC, ISO 8601).
    pub made_at: Option<String>,
}

pub fn folder_for(database: &Path) -> PathBuf {
    database.parent().unwrap_or(Path::new(".")).join(FOLDER)
}

fn copy_to(connection: &Connection, path: &Path) -> Result<(), String> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)
            .map_err(|e| format!("The backups folder couldn't be made ({e})."))?;
    }
    connection
        .execute("VACUUM INTO ?1", [path.to_string_lossy()])
        .map_err(|e| format!("The backup couldn't be made ({e})."))?;
    Ok(())
}

/// Removes the oldest copies whose names start with `prefix`, keeping `KEEP`.
/// Names sort by date or version, so the oldest sort first.
fn prune(folder: &Path, prefix: &str) -> Result<(), String> {
    let mut names = names(folder)?
        .into_iter()
        .filter(|n| n.starts_with(prefix))
        .collect::<Vec<_>>();
    names.sort_by_key(|n| sort_key(n, prefix));
    while names.len() > KEEP {
        std::fs::remove_file(folder.join(names.remove(0))).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Version numbers sort as numbers, so v10 comes after v9.
fn sort_key(name: &str, prefix: &str) -> (u64, String) {
    let rest = &name[prefix.len()..name.len() - EXTENSION.len()];
    (rest.parse().unwrap_or(0), rest.to_string())
}

fn names(folder: &Path) -> Result<Vec<String>, String> {
    let Ok(entries) = std::fs::read_dir(folder) else {
        return Ok(vec![]);
    };
    Ok(entries
        .filter_map(|e| e.ok()?.file_name().into_string().ok())
        .filter(|n| n.ends_with(EXTENSION))
        .collect())
}

fn local_day(connection: &Connection) -> Result<String, String> {
    connection
        .query_row("SELECT date('now', 'localtime')", [], |row| row.get(0))
        .map_err(|e| e.to_string())
}

/// The day's backup, unless today's copy exists. Returns the file made, if any.
pub fn daily(connection: &Connection, folder: &Path) -> Result<Option<PathBuf>, String> {
    let path = folder.join(format!("{DAILY}{}{EXTENSION}", local_day(connection)?));
    if path.exists() {
        return Ok(None);
    }
    copy_to(connection, &path)?;
    prune(folder, DAILY)?;
    Ok(Some(path))
}

/// A copy before migration `version` runs on a database that already has data.
pub fn before_update(
    connection: &Connection,
    folder: &Path,
    version: i64,
) -> Result<PathBuf, String> {
    let path = folder.join(format!("{BEFORE_UPDATE}{version}{EXTENSION}"));
    if !path.exists() {
        copy_to(connection, &path)?;
    }
    prune(folder, BEFORE_UPDATE)?;
    Ok(path)
}

/// A copy of the current database before a restore replaces it.
pub fn before_restore(connection: &Connection, folder: &Path) -> Result<PathBuf, String> {
    let at: String = connection
        .query_row(
            "SELECT strftime('%Y-%m-%dT%H-%M-%S', 'now', 'localtime')",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    let path = folder.join(format!("{BEFORE_RESTORE}{at}{EXTENSION}"));
    copy_to(connection, &path)?;
    prune(folder, BEFORE_RESTORE)?;
    Ok(path)
}

/// The Back up button (ADR-0001): a zip of everything, written to `dest`.
/// It holds a clean copy of the database and every report as Markdown, from
/// Waystone's own copies (ADR-0002), so the zip alone is enough to start over.
pub fn zip_everything(
    connection: &Connection,
    reports: &[(String, String)],
    dest: &Path,
) -> Result<(), String> {
    use std::io::Write;
    let folder = dest.parent().ok_or("That isn't a file in a folder.")?;
    let snapshot = folder.join(format!(".waystone-backup-{}.sqlite3", std::process::id()));
    let _ = std::fs::remove_file(&snapshot);
    copy_to(connection, &snapshot)?;
    let zipped = (|| -> Result<Vec<u8>, String> {
        let database = std::fs::read(&snapshot).map_err(|e| e.to_string())?;
        let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        let mut add = |name: &str, bytes: &[u8]| -> zip::result::ZipResult<()> {
            zip.start_file(name, options)?;
            zip.write_all(bytes)?;
            Ok(())
        };
        add(crate::database::FILE_NAME, &database).map_err(|e| e.to_string())?;
        for (file_name, markdown) in reports {
            add(&format!("reports/{file_name}"), markdown.as_bytes()).map_err(|e| e.to_string())?;
        }
        Ok(zip.finish().map_err(|e| e.to_string())?.into_inner())
    })();
    let _ = std::fs::remove_file(&snapshot);
    let bytes = zipped.map_err(|e| format!("The backup couldn't be made ({e})."))?;
    crate::reports::write_safely(dest, &bytes)
}

/// Every copy, newest first.
pub fn list(folder: &Path) -> Result<Vec<Backup>, String> {
    let mut out = names(folder)?
        .into_iter()
        .filter_map(|name| {
            let kind = [
                (DAILY, "daily"),
                (BEFORE_UPDATE, "before-update"),
                (BEFORE_RESTORE, "before-restore"),
            ]
            .into_iter()
            .find(|(prefix, _)| name.starts_with(prefix))?
            .1;
            let made_at = std::fs::metadata(folder.join(&name))
                .and_then(|m| m.modified())
                .ok()
                .map(iso);
            Some(Backup {
                file_name: name,
                kind: kind.into(),
                made_at,
            })
        })
        .collect::<Vec<_>>();
    out.sort_by(|a, b| {
        b.made_at
            .cmp(&a.made_at)
            .then(b.file_name.cmp(&a.file_name))
    });
    Ok(out)
}

/// The path of a listed copy; anything else (a path, a stray file) is refused.
pub fn resolve(folder: &Path, file_name: &str) -> Result<PathBuf, String> {
    if list(folder)?.iter().any(|b| b.file_name == file_name) {
        Ok(folder.join(file_name))
    } else {
        Err("That backup isn't there any more.".into())
    }
}

fn iso(time: std::time::SystemTime) -> String {
    let seconds = time
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    // Days to a civil date (Howard Hinnant's algorithm), to avoid a date crate.
    let (days, rest) = (seconds.div_euclid(86_400), seconds.rem_euclid(86_400));
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database;

    fn scratch(name: &str) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("waystone-backup-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        folder
    }

    #[test]
    fn makes_one_daily_copy_and_keeps_fourteen() {
        let folder = scratch("daily");
        let connection = database::open(&folder.join(database::FILE_NAME))
            .unwrap()
            .connection;
        let backups = folder_for(&folder.join(database::FILE_NAME));
        // `open` already made today's copy.
        assert_eq!(list(&backups).unwrap().len(), 1);
        assert_eq!(daily(&connection, &backups).unwrap(), None);
        for day in 1..=20 {
            std::fs::write(backups.join(format!("daily-2020-01-{day:02}.sqlite3")), b"").unwrap();
        }
        prune(&backups, DAILY).unwrap();
        let kept = names(&backups).unwrap();
        assert_eq!(kept.len(), KEEP);
        assert!(!kept.contains(&"daily-2020-01-07.sqlite3".to_string()));
        assert!(kept.contains(&"daily-2020-01-08.sqlite3".to_string()));
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn copies_are_whole_databases_and_only_listed_ones_restore() {
        let folder = scratch("copy");
        let connection = database::open(&folder.join(database::FILE_NAME))
            .unwrap()
            .connection;
        let backups = folder_for(&folder.join(database::FILE_NAME));
        let path = before_update(&connection, &backups, 3).unwrap();
        let copy = Connection::open(&path).unwrap();
        let version: i64 = copy
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .unwrap();
        assert_eq!(version, database::MIGRATIONS.last().unwrap().0);
        assert!(resolve(&backups, "before-update-v3.sqlite3").is_ok());
        assert!(resolve(&backups, "../waystone.sqlite3").is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn sorts_update_copies_by_version_number() {
        assert!(
            sort_key("before-update-v10.sqlite3", BEFORE_UPDATE)
                > sort_key("before-update-v9.sqlite3", BEFORE_UPDATE)
        );
        assert_eq!(
            iso(std::time::UNIX_EPOCH + std::time::Duration::from_secs(1_798_761_600)),
            "2027-01-01T00:00:00Z"
        );
    }

    #[test]
    fn zips_the_database_and_the_reports() {
        let folder = scratch("zip");
        let connection = database::open(&folder.join(database::FILE_NAME))
            .unwrap()
            .connection;
        let dest = folder.join("Waystone backup.zip");
        let reports = vec![(
            "2027-03-24 stone.md".to_string(),
            "# A small stone\n".to_string(),
        )];
        zip_everything(&connection, &reports, &dest).unwrap();
        let mut archive = zip::ZipArchive::new(std::fs::File::open(&dest).unwrap()).unwrap();
        let mut names = (0..archive.len())
            .map(|i| archive.by_index(i).unwrap().name().to_string())
            .collect::<Vec<_>>();
        names.sort();
        assert_eq!(names, ["reports/2027-03-24 stone.md", "waystone.sqlite3"]);
        let mut text = String::new();
        std::io::Read::read_to_string(
            &mut archive.by_name("reports/2027-03-24 stone.md").unwrap(),
            &mut text,
        )
        .unwrap();
        assert_eq!(text, "# A small stone\n");
        // No snapshot is left beside the zip.
        let stray = std::fs::read_dir(&folder)
            .unwrap()
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .filter(|n| n.starts_with('.'))
            .count();
        assert_eq!(stray, 0);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
