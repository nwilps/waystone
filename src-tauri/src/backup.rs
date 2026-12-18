//! Automatic backups (ADR-0014): a copy of the database at most once a day
//! when the app opens, and one before an update changes its structure. The
//! last 14 of each are kept, in `backups/` beside the database. And one before
//! the in-app updater installs a new version (ADR-0034), checked before the
//! install may go ahead; the last 5 of those are kept.
//!
//! Copies are made with `VACUUM INTO`, which writes a clean, consistent copy
//! from the open connection, write-ahead log included.

use rusqlite::Connection;
use serde::Serialize;
use std::path::{Path, PathBuf};

pub const FOLDER: &str = "backups";
pub const KEEP: usize = 14;
/// Copies made before an install: each is a whole database, so a few will do.
pub const KEEP_BEFORE_INSTALL: usize = 5;
const DAILY: &str = "daily-";
const BEFORE_UPDATE: &str = "before-update-v";
const BEFORE_RESTORE: &str = "before-restore-";
const BEFORE_INSTALL: &str = "before-install-";
const EXTENSION: &str = ".sqlite3";

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    pub file_name: String,
    /// 'daily', 'before-update' or 'before-restore'. A copy made before the
    /// updater installs is a 'before-update' one too: to the person, both are
    /// "before an update".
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

/// Removes the oldest copies whose names start with `prefix`, keeping `keep`.
/// Names sort by date or version, so the oldest sort first.
fn prune(folder: &Path, prefix: &str, keep: usize) -> Result<(), String> {
    let mut names = names(folder)?
        .into_iter()
        .filter(|n| n.starts_with(prefix))
        .collect::<Vec<_>>();
    names.sort_by_key(|n| sort_key(n, prefix));
    while names.len() > keep {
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
    prune(folder, DAILY, KEEP)?;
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
    prune(folder, BEFORE_UPDATE, KEEP)?;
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
    prune(folder, BEFORE_RESTORE, KEEP)?;
    Ok(path)
}

/// A copy of the database before the updater installs version `to`
/// (ADR-0034). The copy is opened again and checked whole before this
/// answers: the install goes ahead only on `Ok`. Named by the moment, so the
/// oldest sort first, and only the last `KEEP_BEFORE_INSTALL` are kept.
pub fn before_install(connection: &Connection, folder: &Path, to: &str) -> Result<PathBuf, String> {
    let at: String = connection
        .query_row(
            "SELECT strftime('%Y-%m-%dT%H-%M-%S', 'now', 'localtime')",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    let to: String = to
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-'))
        .collect();
    let path = folder.join(format!("{BEFORE_INSTALL}{at}-v{to}{EXTENSION}"));
    // A copy from a try a moment ago, or half of one: made again, whole.
    let _ = std::fs::remove_file(&path);
    copy_to(connection, &path)?;
    if let Err(problem) = check_copy(connection, &path) {
        let _ = std::fs::remove_file(&path);
        return Err(problem);
    }
    prune(folder, BEFORE_INSTALL, KEEP_BEFORE_INSTALL)?;
    Ok(path)
}

/// Whether the copy at `path` opens, is whole, and has the schema of the
/// database it was made from.
fn check_copy(connection: &Connection, path: &Path) -> Result<(), String> {
    let wrong = |e: String| format!("The backup couldn't be checked ({e}).");
    let copy = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| wrong(e.to_string()))?;
    let check: String = copy
        .query_row("PRAGMA quick_check", [], |row| row.get(0))
        .map_err(|e| wrong(e.to_string()))?;
    if check != "ok" {
        return Err(wrong(check));
    }
    let version = |c: &Connection| c.query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0));
    let (mine, its) = (version(connection), version(&copy));
    match (mine, its) {
        (Ok(mine), Ok(its)) if mine == its => Ok(()),
        _ => Err(wrong("its schema is not the database's".into())),
    }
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
                (BEFORE_INSTALL, "before-update"),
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

    /// A scratch folder. Each test closes its databases before removing it:
    /// Windows won't delete a file that is still open.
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
        prune(&backups, DAILY, KEEP).unwrap();
        let kept = names(&backups).unwrap();
        assert_eq!(kept.len(), KEEP);
        assert!(!kept.contains(&"daily-2020-01-07.sqlite3".to_string()));
        assert!(kept.contains(&"daily-2020-01-08.sqlite3".to_string()));
        drop(connection);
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
        drop((copy, connection));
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
        drop((archive, connection));
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn copies_the_data_whole_before_an_install_and_keeps_the_last_five() {
        let folder = scratch("install");
        let path = folder.join(database::FILE_NAME);
        let connection = database::open(&path).unwrap().connection;
        connection
            .execute_batch(
                "INSERT INTO categories (id, created_at, device_id) VALUES ('body', 't', 'd');",
            )
            .unwrap();
        let backups = folder_for(&path);
        let copy = before_install(&connection, &backups, "0.2.0").unwrap();
        let name = copy.file_name().unwrap().to_string_lossy().to_string();
        assert!(name.starts_with(BEFORE_INSTALL) && name.ends_with("-v0.2.0.sqlite3"), "{name}");
        // The copy holds what the database held, and Settings offers it to restore.
        let held: i64 = Connection::open(&copy)
            .unwrap()
            .query_row("SELECT count(*) FROM categories WHERE id = 'body'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(held, 1);
        let listed = list(&backups).unwrap();
        assert!(listed.iter().any(|b| b.file_name == name && b.kind == "before-update"));
        assert!(resolve(&backups, &name).is_ok());
        // Made again at once (a second try, perhaps in the same second): whole again.
        let again = before_install(&connection, &backups, "0.2.0").unwrap();
        assert!(check_copy(&connection, &again).is_ok());

        for second in 0..10 {
            std::fs::write(
                backups.join(format!("{BEFORE_INSTALL}2020-01-01T00-00-{second:02}-v0.1.{second}.sqlite3")),
                b"",
            )
            .unwrap();
        }
        before_install(&connection, &backups, "0.3.0").unwrap();
        let kept = names(&backups)
            .unwrap()
            .into_iter()
            .filter(|n| n.starts_with(BEFORE_INSTALL))
            .collect::<Vec<_>>();
        assert_eq!(kept.len(), KEEP_BEFORE_INSTALL);
        // The newest are kept: today's, then the newest of the old ones.
        assert!(kept.contains(&name));
        assert!(kept.iter().any(|n| n.ends_with("-v0.3.0.sqlite3")));
        assert!(kept.contains(&format!("{BEFORE_INSTALL}2020-01-01T00-00-09-v0.1.9.sqlite3")));
        assert!(!kept.contains(&format!("{BEFORE_INSTALL}2020-01-01T00-00-06-v0.1.6.sqlite3")));
        // The other kinds are not counted against these, nor pruned by them.
        assert!(names(&backups).unwrap().iter().any(|n| n.starts_with(DAILY)));
        drop(connection);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_backup_that_cannot_be_made_says_so_and_leaves_nothing() {
        let folder = scratch("install-fails");
        let path = folder.join(database::FILE_NAME);
        let connection = database::open(&path).unwrap().connection;
        // A file where the backups folder should be: no copy can go in it,
        // whoever the tests run as.
        let blocked = folder.join("blocked");
        std::fs::write(&blocked, "not a folder").unwrap();
        assert!(before_install(&connection, &blocked, "0.2.0").is_err());
        assert!(std::fs::read(&blocked).unwrap() == b"not a folder");
        drop(connection);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_copy_that_is_not_whole_is_refused() {
        let folder = scratch("install-check");
        let path = folder.join(database::FILE_NAME);
        let connection = database::open(&path).unwrap().connection;
        let backups = folder_for(&path);
        let good = before_install(&connection, &backups, "0.2.0").unwrap();
        assert!(check_copy(&connection, &good).is_ok());
        // Cut short, as a full disk would leave it.
        let bytes = std::fs::read(&good).unwrap();
        let cut = backups.join("cut.sqlite3");
        std::fs::write(&cut, &bytes[..bytes.len() / 2]).unwrap();
        assert!(check_copy(&connection, &cut).is_err());
        // Not a database at all.
        std::fs::write(&cut, b"not a database").unwrap();
        assert!(check_copy(&connection, &cut).is_err());
        // A database of another schema.
        std::fs::remove_file(&cut).unwrap();
        Connection::open(&cut).unwrap().execute_batch("PRAGMA user_version = 1; CREATE TABLE x (y);").unwrap();
        assert!(check_copy(&connection, &cut).is_err());
        drop(connection);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
