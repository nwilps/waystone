//! Writing reports out to the user's folder (ADR-0002, ADR-0013).
//!
//! The page builds a report's Markdown; the shell keeps the untouched copy
//! (`store::keep_report`) and writes the file. A report file belongs to the
//! user once written, so Waystone never writes over one: a name already taken
//! gets a number. Each file is written to a temporary name beside it, flushed
//! to disk, then renamed into place, so a crash never leaves half a report.

use serde::Serialize;
use std::io::Write;
use std::path::{Path, PathBuf};

/// What came of writing a report out.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReportWrite {
    pub file_name: String,
    /// The file written, or none when it wasn't.
    pub path: Option<String>,
    /// Why it wasn't, in a plain sentence. None with no path means no folder is set.
    pub problem: Option<String>,
}

/// A report's file name: plain Markdown, in the folder itself.
pub fn check_file_name(name: &str) -> Result<(), String> {
    let ok = name.ends_with(".md")
        && name.len() > 3
        && !name.starts_with('.')
        && !name.contains(['/', '\\', ':', '\0'])
        && name.trim() == name;
    if ok {
        Ok(())
    } else {
        Err(format!("\"{name}\" can't be a report's file name."))
    }
}

/// `name`, or `name (2).md`, `name (3).md`… whichever is free in `folder`.
pub fn free_name(folder: &Path, name: &str) -> String {
    if !folder.join(name).exists() {
        return name.to_string();
    }
    let stem = name.trim_end_matches(".md");
    (2..)
        .map(|n| format!("{stem} ({n}).md"))
        .find(|candidate| !folder.join(candidate).exists())
        .expect("some number is free")
}

/// Writes `bytes` to `path` through a temporary file and a rename, so the
/// file is either all there or not there at all.
pub fn write_safely(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let folder = path.parent().ok_or("That isn't a file in a folder.")?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("That isn't a file name.")?;
    let temporary = folder.join(format!(".{name}.{}.tmp", std::process::id()));
    let written = (|| {
        let mut file = std::fs::File::create(&temporary)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        // Closed before the rename, which Windows can refuse on an open file.
        drop(file);
        std::fs::rename(&temporary, path)
    })();
    if let Err(error) = written {
        let _ = std::fs::remove_file(&temporary);
        return Err(format!("The file couldn't be written ({error})."));
    }
    Ok(())
}

/// Writes a report into `folder` under a free name, never over a file.
pub fn write_out(folder: Option<&str>, file_name: &str, markdown: &str) -> ReportWrite {
    let Some(folder) = folder else {
        return ReportWrite {
            file_name: file_name.into(),
            path: None,
            problem: None,
        };
    };
    let folder = PathBuf::from(folder);
    if !folder.is_dir() {
        return ReportWrite {
            file_name: file_name.into(),
            path: None,
            problem: Some("Your report folder can't be found. Choose it again in Settings.".into()),
        };
    }
    let name = free_name(&folder, file_name);
    let path = folder.join(&name);
    match write_safely(&path, markdown.as_bytes()) {
        Ok(()) => ReportWrite {
            file_name: name,
            path: Some(path.to_string_lossy().into_owned()),
            problem: None,
        },
        Err(problem) => ReportWrite {
            file_name: name,
            path: None,
            problem: Some(problem),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("waystone-reports-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn accepts_only_plain_markdown_names() {
        assert!(check_file_name("2027-03-24 Waystone quarterly stone.md").is_ok());
        for bad in [
            "notes.txt",
            "../escape.md",
            "a/b.md",
            ".hidden.md",
            ".md",
            " padded.md",
        ] {
            assert!(check_file_name(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn never_writes_over_a_file_and_leaves_no_temporary_files() {
        let folder = scratch("write");
        let place = folder.to_string_lossy().into_owned();
        let first = write_out(Some(&place), "stone.md", "# First\n");
        assert_eq!(first.file_name, "stone.md");
        std::fs::write(folder.join("stone.md"), "# First, with my notes\n").unwrap();
        let again = write_out(Some(&place), "stone.md", "# First\n");
        assert_eq!(again.file_name, "stone (2).md");
        assert_eq!(
            std::fs::read_to_string(folder.join("stone.md")).unwrap(),
            "# First, with my notes\n"
        );
        assert_eq!(
            std::fs::read_to_string(folder.join("stone (2).md")).unwrap(),
            "# First\n"
        );
        let leftovers = std::fs::read_dir(&folder)
            .unwrap()
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .filter(|n| n.ends_with(".tmp"))
            .count();
        assert_eq!(leftovers, 0);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn says_why_when_there_is_nowhere_to_write() {
        let none = write_out(None, "stone.md", "#");
        assert_eq!((none.path, none.problem), (None, None));
        let gone = write_out(Some("/no/such/waystone/folder"), "stone.md", "#");
        assert!(gone.path.is_none());
        assert!(gone.problem.unwrap().contains("can't be found"));
    }
}
