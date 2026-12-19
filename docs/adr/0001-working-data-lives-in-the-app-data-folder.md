# Working data lives in the app-data folder; reports live elsewhere

*Decided 2026-12-08 with Noah. Amended by ADR-0003; automatic backups are added by ADR-0014. "Never
reads a report back" is relaxed by ADR-0032: reports now carry a full record for a later import (not
built). ADR-0034: an update never reaches the app-data folder, and the data is backed up before one
installs. ADR-0038: the folder is named `com.waystone.app` (it was `com.nwilps.waystone`).*

Waystone's working data (meeting answers, the daily log, categories, goals, the trajectory,
settings, time-capsule questions, which questions have been drawn) lives in the platform's normal
app-data folder, not in Documents. Reports are written separately, to Prime Radiant or any folder
the user picks, for reading only. The app never reads a report back.

**Why.** The app is the engine; the reports are what the user keeps. The working data is an
implementation detail, and a hidden folder protects what is meant to stay hidden (the blind felt
score, time-capsule questions). It is also where apps normally keep their data.

**Nobody is locked in.** Settings will offer *Open data folder*, *Back up* (a zip of everything)
and a way to move the data. The data is one SQLite database (ADR-0003): a synced folder is fine
for backups, but the file must never be live-edited from two devices at once.

**Sync.** No built-in git or cloud sync; local-first. The data is designed for several devices
from day one so a phone app can come later (ADR-0003).

**Rejected.** A visible `~/Documents/Waystone` folder: easier to find, but it invites editing,
exposes hidden content, and fills Documents with files nobody should open.

## In the code

The shell opens `waystone.sqlite3` in Tauri's app *local* data folder (on Linux,
`~/.local/share/com.waystone.app/`), so that a roaming Windows profile never copies the database
behind the app's back.
