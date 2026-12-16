# Temporary dev tools: reset a meeting, wipe everything, and a flow map

*Asked for by Noah on 2026-12-09, for the onboarding's dry run; built by an agent, for Noah to
review. Temporary: delete them (the list is below) once the meetings have had their dry runs. Makes
a deliberate, dev-only exception to ADR-0005's "nothing is ever deleted".*

**Only in dev mode.** `npm run app:dev` runs `tauri dev` with `WAYSTONE_DEV=1`. Dev mode is on only
when the build is a debug build *and* that variable is `1`; the Rust side decides
(`dev::enabled`), and the page asks it through the typed `dev_status` command. In `npm run app` and
in any release build, `dev_status` says off, the Dev button and Settings section stay empty, and
every other dev command refuses with an error, in Rust, whatever the page does. A release build can
never turn it on: `cfg!(debug_assertions)` is the constant `false` there. The dev code is still
compiled into a release build (the commands must exist to be registered), but it is unreachable,
and the optimiser drops what it can.

*Added to by ADR-0027: a third dev tool, the wording editor, with its own removal list. The wording
editor itself was removed by ADR-0033; Edit words (ADR-0029) remains.*

## Reset the current meeting

Removes the open meeting, or with none open the newest, and everything it wrote: answers, felt
scores, Memories, areas, goals, Signals, the trajectory, tasks, the focus, its report copy, its steps,
its question draw, skips, drafts. The app is then as it was before the meeting started. Report files
already written to the reports folder are left alone, and the confirmation says so.

**How "what the meeting created" is found.** The schema names the meeting on some rows (steps,
answers, Memories, felt scores, draws, the report, tasks planned at it, versions and focus choices
made with a reason), but not all: the onboarding saves its areas, goals, Signals and trajectory
without a meeting, as plain dated setup. So the reset goes by time as well: every row written
at or after the meeting's `started_at` (each table's own moment column: `recorded_at`,
`created_at`, `logged_at`, `entered_at`, `reached_at`, `drawn_at`, `written_at`, `skipped_at`,
`updated_at`), plus every row naming the meeting. Because only one meeting is open at a time, the
meeting reset is always the newest, so "since it started" is exactly "the state before it". This
includes check-ins logged after it. Moments are UTC text from one clock on one device, so they
compare correctly; rows from other devices don't exist yet (sync is not built).

- **The onboarding** is the first meeting, so resetting it removes everything, local settings
  (the report folder, early meetings) included: the fresh-install dashboard of ADR-0017.
- **Any other meeting** keeps local settings: they are preferences, not something a meeting made.

**Safely.** It runs in one transaction. The append-only triggers are switched off for that
connection only (`SQLITE_DBCONFIG_ENABLE_TRIGGER`), never dropped from the schema, and switched back
on afterwards whatever happened. Before committing, `PRAGMA foreign_key_check` must find nothing:
if any row left behind would point at a removed one (a version naming a removed area, say), nothing
is removed and the user is told why. Tables are emptied children first, and a test checks that the
list names every table but `this_device` and `schema_migrations`, so a new migration can't be
forgotten.

## Wipe everything

Empties every table but `this_device` and `schema_migrations`: the empty, fully migrated database
of a fresh install, with the same device ID. The backups folder and report files are left alone.

**Both actions** make a backup first, with the restore's own `before-restore-…` copy, so it is
listed in Settings and can be restored there, and ask one plain confirmation: "This can't be undone,
though a backup is saved first." No toasts; the outcome is said in the Dev dialog.

## The flow map

A Dev-only screen listing every step of the onboarding (day one and day two) and of the quarterly
and yearly meetings, in order. Each step shows its name and day, the script's words from `content/`
with the placeholders filled with invented example values ({name} is "Sam"), the questions it asks
with each one's tags, and what the user enters there. A selector previews each faith preference
(and each tradition with questions), or every question at once with its tags.

**It can't drift from the app.** The steps come from `onboardingSteps` and `meetingSteps`, the
lists the app resumes by; the words come from the same files and parser; the questions are filtered
by the real `forPreference`. Only the step names and the "what you enter" lines are written in
`app/src/dev/flow-map.ts`, and a test fails if a step has neither. Tests also check that the map's
steps and questions equal what the app would ask.

**Copy as Markdown** puts the whole map on the clipboard; **Save as Markdown** asks where with the
system's save dialog and writes it like a report: through a temporary file and a rename, under a
free name, never over a file.

**Jump here: a scratch copy in memory.** Of the two options (refuse when earlier data is missing,
or run against a scratch copy) the scratch copy is safer and simpler. Safer, because the real
screens write as they go, and a jump into the middle of a meeting would otherwise write into real
data; simpler, because the jump becomes the app's own resume: the step is recorded as reached in
the scratch copy, and the real onboarding or meeting screen opens on it, unchanged.

- The shell swaps its connection for an **in-memory** copy of the database (or an empty one, for
  the onboarding once it is finished) and keeps the real one aside. No second file exists, so
  backups and the data folder can't be confused, and quitting during a scratch run loses only the
  scratch copy.
- The scratch copy forgets the report folder, so finishing a meeting in it writes no file, and it
  takes the previewed faith preference (and an invented name and birthday if it has none), so the
  steps match the map.
- It still refuses, plainly, what has nothing to stand on: a quarterly or yearly step before a
  finished onboarding, a step of one meeting while another is open, and "every question" (no one's
  meeting).
- A banner says a scratch run is open, with "Leave the scratch run". Reset, wipe, restore and the
  Back up zip refuse until it is left.

## Removing them

Delete:

- `app/src/dev/` (the whole folder).
- `src-tauri/src/dev.rs`.
- `test/app/dev/` (the whole folder).
- This ADR, or mark it superseded.
- The wording editor too: ADR-0027 lists its files and lines, and ADR-0029 those of Edit words.
- Preview a date too (dev mode only since 2026-12-13): ADR-0031 lists its files and lines.
- The window's size in Settings' Dev section (2026-12-13, to check ADR-0015's reference size): `app/src/dev/window-size.ts`, its `.dev-unit-probe` in `dev.css`, the `dev.window` keys in `content/interface/everyday.txt`, and `test/app/dev/window-size.test.ts`.

Then remove every line marked `DEV-TOOLS` (`git grep -n DEV-TOOLS` lists them):

- `src-tauri/src/lib.rs`: `pub mod dev;` and the six `dev::…` lines in `generate_handler!`.
- `src-tauri/src/commands.rs`: the `refuse_in_scratch` line in `restore_backup` and in `back_up`.
- `app/src/data/client.ts`: the `../dev/types.ts` import and the six `dev…` functions.
- `app/src/screens/dashboard.ts`: the `devButton` import and its line in the nav.
- `app/src/screens/settings.ts`: the `devSettingsSection` import and its line.
- `test/app/flow.test.ts`: the `dev_status` handler and the "no Dev button" line.
- `package.json`: the `app:dev` script.
- `AGENTS.md`: the `npm run app:dev` line.

Two test edits can stay as they are, since they still work without the folder:
`test/app/client.test.ts` also reads `dev::` commands from `lib.rs`, and
`test/app/no-styling-literals.test.ts` also checks `app/src/dev/` when it exists.
