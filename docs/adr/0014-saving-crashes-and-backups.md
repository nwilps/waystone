# Saving, crashes and backups

*Decided 2026-12-08 with Noah. Adds automatic backups to ADR-0001's manual one. ADR-0034 adds a
backup before every install of an update, and saving what is being typed when the window closes.*

**Everything saves the moment it's entered.** There is no Save button. SQLite survives crashes and
power cuts mid-write.

**An unfinished meeting reopens at the exact question,** with the answers intact.

**Automatic backups.** When the app is opened, at most once a day, it copies the database into the
app-data folder and keeps the last 14 copies. It always makes a copy right before an update changes
the database's structure. Restore lives in Settings. This is on top of the manual Back up button
(ADR-0001).

**Edits outside the app don't matter.** Reports are the only files the user edits, and the app never
reads them back (ADR-0002). ADR-0032 writes them so they could be imported later; no importer is
built.

**Why daily is enough.** The database stays tiny (likely a few MB even after years), so 14 copies
cost tens of MB and a fraction of a second. Copies on the same disk protect against corruption, bad
updates and mistakes, not a dead drive; the manual backup or a synced folder covers that.

## In the code

- Text being typed is saved after a short pause and when the field is left. Long-form text that
  becomes dated history (the trajectory) is kept in `drafts` while it is typed, so a crash loses
  nothing and a version is written only once the text is settled.
- `src-tauri/src/backup.rs` makes the copies with `VACUUM INTO` in `backups/` beside the database:
  `daily-YYYY-MM-DD.sqlite3` (the last 14 kept) and `before-update-vN.sqlite3` (the last 14 kept),
  made before migration N runs on a database that already holds data. Restoring first copies the
  current database aside as `before-restore-…`.
- A backup that can't be made (a full disk, a backups folder that can't be written) never stops
  Waystone opening. `database::open` logs it and returns it with the open database; the dashboard
  and Settings say so quietly, and the next opening tries again. A copy before an update that
  fails doesn't stop the update either: each migration runs in its own transaction.
