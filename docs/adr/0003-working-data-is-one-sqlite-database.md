# Working data is one SQLite database; check-ins are entries, never edited

*Decided 2026-12-08 with Noah.*

All working data lives in a single SQLite database in the app-data folder (ADR-0001): check-ins,
meeting answers (saved as the user types), categories, goals, the trajectory, settings, time-capsule
questions and the safety copies of reports (ADR-0002).

**Check-ins are entries.** Each check-in is a row with its own unique ID, the day it is for, what
was tracked, the value, when it was logged, and on which device. A correction or a backfill adds a
new row; the newest row for a day wins. The app shows this as a simple per-day view. Corrections
keep their history, and syncing devices later only means exchanging rows the other lacks, with no
"whose edit wins" problem.

**Sync** between devices (the future phone app) will be done by Waystone exchanging rows, never by
syncing the database file through Syncthing or Dropbox.

**Why.** Waystone's data is numbers and answers the app queries constantly (totals, streaks,
quarterly scores), and users aren't meant to edit it. A database gives crash-safe all-or-nothing
saves, fast queries and enforced types. SQLite is one local file with no server, and a format the
Library of Congress recommends for long-term storage. Ownership comes from the Markdown reports and
the Back up button.

**Rejected.** Plain-text logs like Write-ist's ledger (readable, but weaker for crash safety and
queries; readability isn't a goal here). One editable row per day (loses correction history, and
makes sync conflict-prone). Hosted sync such as Google Sheets or Firebase (depends on a company's
server). Write-ist's ADR-0012 (plain text) and ADR-0017 (the ledger) do not carry over.

## In the code

- `src-tauri/migrations/` holds the schema as numbered SQL migrations, applied by the Rust shell
  with rusqlite at startup, each in a transaction, and recorded in `schema_migrations` and
  `PRAGMA user_version`. A shipped migration is never edited.
- Every row that will travel between devices has a random text ID and a device ID.
- History tables are append-only: triggers refuse UPDATE and DELETE.
