//! DEV-TOOLS (ADR-0027): the wording editor's two commands, to read a file in
//! the repo's `content/` folder and to write one back. Temporary, like the
//! rest of the dev tools (ADR-0022); remove this file with them.
//!
//! - **Only in dev mode**: both refuse unless `dev::enabled()` (a debug build
//!   started with `WAYSTONE_DEV=1`).
//! - **Only `content/`**: the folder of the working tree this build was made
//!   from (`CARGO_MANIFEST_DIR/../content`), never the installed app's. A
//!   path is a plain relative one of lowercase names: no `..`, no absolute
//!   path, no backslash, no symbolic link, nothing in `brand/` (Noah's title
//!   is kept byte for byte), and only `.txt` files that exist already, or the
//!   change list `editor-changes.md`.
//! - **Never over someone else's edit**: a write names the text it expects
//!   on disk, and is refused if the file has changed since it was read.
//!   It goes through a temporary file and a rename, like a report.
//!
//! The page checks the words with the real parsers before it asks to write;
//! the shell only guards where they go.

use crate::dev;
use crate::reports;
use crate::store::Result;
use serde::Deserialize;
use std::path::{Path, PathBuf};

/// The change list's name, the one file that isn't a `.txt`.
pub const CHANGE_LIST: &str = "editor-changes.md";

/// The repo's `content/` folder, as this build found it.
fn content_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("content")
}

fn component_ok(part: &str) -> bool {
    let mut chars = part.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_lowercase() || c.is_ascii_digit())
        && part
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '-' | '_'))
        && !part.contains("..")
}

/// Where `relative` lives under `root`, or why it can't be touched.
pub fn content_path(root: &Path, relative: &str) -> Result<PathBuf> {
    let refuse = || {
        Err(format!(
            "\"{relative}\" isn't a file the wording editor may touch."
        ))
    };
    let parts: Vec<&str> = relative.split('/').collect();
    if relative.is_empty() || parts.iter().any(|p| !component_ok(p)) || parts[0] == "brand" {
        return refuse();
    }
    if !(relative.ends_with(".txt") || relative == CHANGE_LIST) {
        return refuse();
    }
    let root = root
        .canonicalize()
        .map_err(|e| format!("The content folder can't be found ({e})."))?;
    let path = parts.iter().fold(root.clone(), |p, part| p.join(part));
    // A symbolic link anywhere could lead out of the folder.
    let mut walk = root.clone();
    for part in &parts {
        walk = walk.join(part);
        if walk
            .symlink_metadata()
            .map(|m| m.file_type().is_symlink())
            .unwrap_or(false)
        {
            return refuse();
        }
    }
    let parent = path.parent().ok_or("That isn't a file in a folder.")?;
    let inside = parent
        .canonicalize()
        .map(|p| p.starts_with(&root))
        .unwrap_or(false);
    if !inside || (relative != CHANGE_LIST && !path.is_file()) {
        return refuse();
    }
    Ok(path)
}

/// A file's text; the change list reads as empty until it exists.
pub fn read_in(root: &Path, relative: &str) -> Result<String> {
    let path = content_path(root, relative)?;
    if relative == CHANGE_LIST && !path.exists() {
        return Ok(String::new());
    }
    std::fs::read_to_string(&path).map_err(|e| format!("{relative} couldn't be read ({e})."))
}

/// One file to write: its new text, and the text it must still hold.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentWrite {
    pub path: String,
    pub text: String,
    pub expected: String,
}

/// Writes each file over its old text, but only once every path is allowed
/// and every file still holds what it was expected to: all or nothing
/// refused, so one save never leaves half its files changed by a refusal.
pub fn write_all_in(root: &Path, files: &[ContentWrite]) -> Result<()> {
    let mut checked = Vec::new();
    for file in files {
        let path = content_path(root, &file.path)?;
        if read_in(root, &file.path)? != file.expected {
            return Err(format!("{} changed on disk since the editor opened it. Open it again to see the new words, then make your change.", file.path));
        }
        checked.push((path, file));
    }
    for (path, file) in checked {
        reports::write_safely(&path, file.text.as_bytes())?;
    }
    Ok(())
}

/// Writes `text` over `relative` if the file still holds `expected`.
pub fn write_in(root: &Path, relative: &str, text: &str, expected: &str) -> Result<()> {
    write_all_in(
        root,
        &[ContentWrite {
            path: relative.into(),
            text: text.into(),
            expected: expected.into(),
        }],
    )
}

#[tauri::command]
pub fn dev_read_content(path: String) -> Result<String> {
    dev::require(dev::enabled())?;
    read_in(&content_root(), &path)
}

#[tauri::command]
pub fn dev_write_content(files: Vec<ContentWrite>) -> Result<()> {
    dev::require(dev::enabled())?;
    write_all_in(&content_root(), &files)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A scratch `content/` with a file in it, and a secret beside it.
    fn scratch(name: &str) -> PathBuf {
        let base =
            std::env::temp_dir().join(format!("waystone-wording-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(base.join("content/onboarding")).unwrap();
        std::fs::create_dir_all(base.join("content/brand")).unwrap();
        std::fs::write(
            base.join("content/onboarding/script.txt"),
            "[cairn]\nA stone.\n",
        )
        .unwrap();
        std::fs::write(base.join("content/brand/logo.txt"), "ART").unwrap();
        std::fs::write(base.join("secret.txt"), "keep out").unwrap();
        base.join("content")
    }

    #[test]
    fn refuses_outside_dev_mode() {
        let error = dev::require(false).unwrap_err();
        assert!(error.contains("npm run app:dev"));
        // The tests are not started with WAYSTONE_DEV=1, so the commands refuse.
        if std::env::var(dev::ENV).is_err() {
            assert!(dev_read_content("onboarding/script.txt".into()).is_err());
            assert!(dev_write_content(vec![ContentWrite {
                path: "onboarding/script.txt".into(),
                text: "x".into(),
                expected: "".into()
            }])
            .is_err());
        }
    }

    #[test]
    fn writes_only_inside_content() {
        let root = scratch("paths");
        for bad in [
            "../secret.txt",
            "onboarding/../../secret.txt",
            "/etc/passwd",
            "onboarding\\script.txt",
            "brand/logo.txt",
            "onboarding/script.md",
            "Onboarding/script.txt",
            "",
            "onboarding/new.txt",
            "./onboarding/script.txt",
            "onboarding//script.txt",
        ] {
            assert!(content_path(&root, bad).is_err(), "{bad} should be refused");
            assert!(
                write_in(&root, bad, "x", "").is_err(),
                "{bad} should not be written"
            );
        }
        assert_eq!(
            std::fs::read_to_string(root.join("../secret.txt")).unwrap(),
            "keep out"
        );
        assert!(content_path(&root, "onboarding/script.txt").is_ok());
        assert!(content_path(&root, CHANGE_LIST).is_ok());
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_symbolic_link_out() {
        let root = scratch("link");
        std::os::unix::fs::symlink(root.join("../secret.txt"), root.join("onboarding/away.txt"))
            .unwrap();
        assert!(content_path(&root, "onboarding/away.txt").is_err());
        std::os::unix::fs::symlink(root.join(".."), root.join("up")).unwrap();
        assert!(content_path(&root, "up/secret.txt").is_err());
    }

    #[test]
    fn writes_a_file_and_never_over_a_newer_one() {
        let root = scratch("write");
        let before = read_in(&root, "onboarding/script.txt").unwrap();
        write_in(
            &root,
            "onboarding/script.txt",
            "[cairn]\nA small stone.\n",
            &before,
        )
        .unwrap();
        assert_eq!(
            read_in(&root, "onboarding/script.txt").unwrap(),
            "[cairn]\nA small stone.\n"
        );
        // Expecting the old words: someone changed the file since, so nothing is written.
        let error =
            write_in(&root, "onboarding/script.txt", "[cairn]\nGone.\n", &before).unwrap_err();
        assert!(error.contains("changed on disk"));
        assert_eq!(
            read_in(&root, "onboarding/script.txt").unwrap(),
            "[cairn]\nA small stone.\n"
        );
    }

    #[test]
    fn starts_the_change_list_when_there_is_none() {
        let root = scratch("changes");
        assert_eq!(read_in(&root, CHANGE_LIST).unwrap(), "");
        write_in(&root, CHANGE_LIST, "# Changes for Claude\n", "").unwrap();
        assert_eq!(
            read_in(&root, CHANGE_LIST).unwrap(),
            "# Changes for Claude\n"
        );
    }

    #[test]
    fn writes_nothing_when_any_file_is_refused() {
        let root = scratch("all");
        let before = read_in(&root, "onboarding/script.txt").unwrap();
        let files = [
            ContentWrite {
                path: "onboarding/script.txt".into(),
                text: "[cairn]\nChanged.\n".into(),
                expected: before.clone(),
            },
            ContentWrite {
                path: "../secret.txt".into(),
                text: "gotcha".into(),
                expected: "keep out".into(),
            },
        ];
        assert!(write_all_in(&root, &files).is_err());
        assert_eq!(read_in(&root, "onboarding/script.txt").unwrap(), before);
    }
}
