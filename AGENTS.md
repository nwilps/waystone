# Waystone

A local-first life review application: yearly and quarterly meetings, a quick daily check-in, and a
Markdown report written at the end of each meeting. See [`README.md`](README.md).

**Status: foundations, onboarding, dashboard, meetings and reports.** Built: the Tauri shell, the
SQLite database with its migrations, typed data commands, automatic backups and the zip Back up
(`src-tauri/`), the scoring engine (`src/scoring/`), the two-day onboarding (ADR-0012, with the
guided goals, load check and review of ADR-0018), missed meetings waiting until held or skipped
(ADR-0019), the
dashboard (ADR-0015), the quarterly and yearly meetings with the felt-vs-tracked reveal
(ADR-0010), the Markdown reports (ADR-0002, ADR-0013) in the master layout with Suggestions, a full
record for a later import (no importer yet) and the Meeting report slide (ADR-0032), the onboarding's start-small tone (ADR-0020),
the faith and spirituality preference (ADR-0021), and the onboarding redesigned after its dry run
(ADR-0026): felt scores set at one calm moment on a slider (ADR-0023), memory prompts, the memory of
the day and the memories pool (ADR-0024), and the trajectory by area with stepping stones in two
stages (ADR-0025), and its second round (ADR-0028): six goal cards on one screen an area, a 1–10
goal's target from where you start with a quarterly check, optional screens to order the goals and
elevate one, and merged screens; and the first visual pass (ADR-0030, spec in
`docs/design/visual-pass.md`): light and dark, the two bundled faces, cards on a topographic map, the
dashboard as cards, meeting slides with arrow keys, gentle motion, and its later rounds (hover and focus as a soft fill,
never a ring, and none on a slider; one hand-drawn cairn at every size; hand-drawn pictures in `ui/sketch.ts`; Waystone's own dropdowns in `ui/dropdown.ts`). The Past view lists the stones and the memories and can write a report again. Updates, checked
for and installed only when asked, with a backup before every install, and the release workflow for
Windows, macOS and Linux (ADR-0034, `docs/RELEASING.md`). Charts, the cairn history, Signals notes and time capsules are not started.
Don't build ahead of the design.

## The decisions

**`docs/adr/` is the source of truth.** ADR-0001 to ADR-0016 restate the decisions made with Noah on
2026-12-08; later ones are dated in their own text. Read the ADRs your work touches, not all of them:

- Data and storage: 0001 (where data lives), 0002 (reports), 0032 (the report's layout, its
  Suggestions and full record, and the Meeting report slide), 0003 (SQLite, check-ins as entries),
  0005 (dated history), 0014 (saving, crashes and backups), 0024 (memories, with or without a
  meeting), 0025 (the trajectory by area, stones by stage).
- Content: 0004 (meeting scripts and the question pool), 0021 (the faith preference and the
  content files' quiet tags), 0026 (follow-up lines and drawn screens, the glossary), 0027 (the
  interface's words in `content/interface/` and the change list for Claude; its wording editor
  removed by 0033), 0029 (Edit words: changing words where they stand, in dev mode only), 0033
  (Edit words' flag and new Waystone words; the reminder's card, no scroll bars, scroll chevrons).
- Scoring: 0005, 0006 (the rollup tree), 0007 (frequency, negative frequency, calendar weeks,
  missing days), 0008 (qualitative), 0009 (1–10 goals and Signals), 0011 (tasks).
- What the user sees, and when: 0010 (the blind felt score), 0023 (felt scores set at one calm
  moment, on a slider), 0012 (onboarding), 0026 (the onboarding redesigned), 0013 (what a
  report contains, changed by 0032), 0015 (app layout), 0016 (smaller decisions: backfill, trajectory, day end,
  name and birthday, and more), 0017 (a fresh install opens on the dashboard), 0018 (the
  onboarding's guided goals, load check and review), 0019 (a missed meeting waits), 0020 (the
  onboarding starts small: one goal an area, or none, watched), 0028 (the onboarding's second
  round: goal cards, rating targets, merged screens), 0030 (the first visual pass: light and dark,
  faces, cards, the dashboard's cards and pills, meeting slides and their arrow keys, motion), 0031
  (preview a date, temporary and dev mode only: `currentDay()` in `app/src/logic/today.ts` is the
  only clock for today, and while a day is previewed the data client refuses every write), 0035
  (clean-up round 1: click outside closes a dialog, Settings by section down the left, the small Add
  memory and Add task dialogs, Signals added from a field in their panel, quiet hovers, the note when
  a plan begins, Past greyed out), 0036 (clean-up round 2: one LED gauge for every rating and felt
  score, Settings in rows with the name left and the control right, changes outside a meeting from
  today, Signals renamed or retired with no reason, the memory card that never scrolls), 0037
  (clean-up round 3: Settings' forms under what they change, with Save, Retire or Drop and a small
  cross; a goal added in Settings with the goal cards; the birthday in three boxes; the dialogs'
  bare close button), 0038 (before the Mac: the identifier `com.waystone.app` and the data carried
  over; the hidden Tasks area, "Generic" when editing a task, Light with no felt score; Settings ▸
  Memories; levels and priorities small to big; no system menu or stray selection; Delete or
  Backspace clears a gauge), 0039 (history starts at the first meeting's plan: no task, focus or
  meeting before its first quarter, `firstQuarter` in `app/src/logic/onboarding.ts`; the one-time
  repair in migration 10).
- Releases: 0034 (updates only when asked, a backup before every install, saving on close, the
  release workflow; how to release in `docs/RELEASING.md`, where the data lives there too).

A new decision gets a new ADR, numbered next, saying who decided it and when. An ADR that changes an
earlier one says so at its top, and the earlier one gets a line pointing at it.

## Branch and pull-request rules

- Every change goes through a pull request that Noah reviews and merges.
- **Agents never push to `main` and never merge into `main`.** An agent opens the pull request and
  stops there. No force-pushes, tags or releases.
- **The work is not finished until the pull request shows your last commit.** `git log
  origin/main..HEAD` says what the remote has not got.
- **Every pull request adds a line to `CHANGELOG.md`,** under **Unreleased**: what changed, in plain
  words for the people using Waystone. A release moves those lines under its version
  (`docs/RELEASING.md`).
- **CI runs the type check, the tests and `cargo test` on every pull request,** on Linux, macOS
  and Windows (`.github/workflows/ci.yml`). Still run `cargo test` in `src-tauri/` yourself when you
  change the shell or a migration. A test must pass on all three: build paths with `/` or compare
  them with `\` turned to `/`, and close a file or database before deleting it.

## Commands

- `npm run app` — the app, through `tauri dev`.
- `npm run app:dev` — the same with the temporary dev tools on (DEV-TOOLS, ADR-0022): reset a
  meeting, wipe everything, the flow map, Edit words (ADR-0029, ADR-0033), Preview a date
  (ADR-0031).
  Don't build on them; they are to be deleted.
- `npm run app:build:linux` — the `.deb` and the AppImage, the AppImage made to run on Wayland and
  checked (`docs/BUILDING.md`).
- A release: a `v*` tag runs `.github/workflows/release.yml` (`docs/RELEASING.md`). Agents never
  push tags.
- `npm test` — every TypeScript test (`vitest run`).
- `npm run typecheck` — `tsc --noEmit`.
- `cd src-tauri && cargo test` — the shell: migrations, the data commands' logic, backups.

## Where things live

- `app/` — the webview, plain TypeScript and DOM with no framework: `src/main.ts` always opens the
  dashboard, which starts the onboarding until it is finished (ADR-0017).
  - `src/data/` — the typed client for the Tauri commands. The only way to the data.
  - `src/logic/` — the interface's pure logic (step order and resume, week counts, calendar day
    states, countdown, ages, suggestions; for the onboarding: guided goals and what 100 means,
    the goal cards in `guided-goals.ts` (drawn by `screens/goal-cards.ts`, for the onboarding and Settings),
    the Tasks area and which lists see it (`tasks-area.ts`, ADR-0038), ordering and elevating in `order.ts`, a 1–10 goal's target and
    growth in `rating-goals.ts`, the load check with its tunable thresholds in `load.ts`, the typed birth date,
    which Waystone words are taught where (`glossary.ts`); who is asked which tagged question, in
    `faith.ts`; light and dark (`theme.ts`); the meeting's arrow keys (`keys.ts`); felt drafts and the slider's words (`felt.ts`), memory prompts and the memory of
    the day (`memories.ts`), active time (`time.ts`), what is still unsaved when the window closes (`saving.ts`), the update
    store (`updates.ts`), the trajectory by area (`trajectory.ts`); for
    meetings:
    availability windows and missed meetings, the question draw, the reveal's staging in
    `reveal.ts`, task review, period scores and the report's Markdown in `report.ts`, its
    Suggestions in `report-suggestions.ts`, its full record in `full-record.ts` (format in
    `docs/report-record.md`), and the report's Markdown read for the Meeting report slide in
    `markdown.ts`, drawn by `ui/markdown.ts`). No DOM;
    unit-tested in `test/app/logic/`.
  - `src/screens/` and `src/ui/` — the screens, and the small pieces they share. Every meeting,
    the onboarding included, runs in `stepper.ts`; steps both use are in `shared-steps.ts`. A step
    can page within itself (`advance`/`retreat`, one area a page, in `paged.ts`) and jump to another
    (`goTo`, the review's Edit buttons). Every rating and felt score is set on the one LED gauge,
    `ui/led-gauge.ts`: ten bars for a 1–10 rating, a hundred for a felt score (`feltGauge` in
    `ui/felt-slider.ts`, colours in `logic/felt-colour.ts`); every field of several lines is made by `ui/writing.ts`; an underlined Waystone word is `ui/term.ts`, its reminder placed by `logic/tip-place.ts`. A box that scrolls gets its chevrons from `ui/scroll-chevrons.ts` (no scroll bars anywhere). Every dashboard card is made by `ui/panel.ts`, its plus too. Every Settings row is `ui/setting-row.ts`; every Settings form that opens under its row is `ui/inline-form.ts`. Every dropdown is `ui/dropdown.ts`, wrapping a hidden `<select>`; every typed date is three boxes, `ui/date-boxes.ts`; the pictures are drawn by
    hand with `ui/sketch.ts` (`ui/cairn.ts`, `ui/scenes.ts`). The marks' pictures are `ui/scenes.ts`. Enter in a field is `enterMove` in `logic/keys.ts`. Every date shown is written by `logic/dates-format.ts`. `questions.ts` holds every shipped question, filtered by the faith
    preference; `faith-picker.ts` asks it, on the first screen and in Settings.
  - `src/style/` — all styling values in `tokens.css`; no other stylesheet holds a literal,
    enforced by `test/app/no-styling-literals.test.ts`. That includes the layout at each window size
    and the two faces, `--face-reading` and `--face-interface`, bundled in `fonts/` with their OFL
    licences (`test/app/tokens.test.ts`). Every length is written in `--unit`, a pixel at the
    1650x928 CSS-pixel reference that scales with the window (ADR-0015, `test/app/layout-scale.test.ts`);
    the window's size, and the containers that size words, come in as pixels from `ui/sizes.ts`.
    `topo.svg` is the background map, drawn as a mask.
- `content/` — text that ships with the app (ADR-0004): prompts and meeting scripts, one entry per
  line under `[section]` lines, a question optionally ending in quiet `@tags` (ADR-0021), a `+ `
  line under a question being a follow-up field on its screen, and a `[bucket] draw N` drawing N
  fields from its follow-ups (ADR-0026). A script's first line starting `= ` is the screen's
  heading. `glossary.txt` holds each Waystone word's reminder, `memory-nudges.txt` the memory
  prompts' nudges.
  `interface/` holds the interface's own words, `[key]` and one line each, read with
  `copyFrom` (`app/src/logic/copy.ts`): never write a user-facing string in a screen; add a key.
  `editor-changes.md` is Noah's change list for Claude (ADR-0027): screens flagged to delete,
  merge, move or change, and mockup cards. Work through it when asked. The syntax of every file
  is in `docs/content-syntax.md`.
  `meetings/` holds, per meeting type, its script, its questionnaire
  (always asked) and its pool (drawn at random). All of it is drafts, marked `# DRAFT`, for Noah to
  replace. `brand/` holds Noah's ASCII title, kept byte for byte (not a draft).
- `src/scoring/` — the scoring engine. Pure TypeScript: no DOM, no database, no Tauri. Every
  tunable number is a named constant in `constants.ts`. One file per tracking style in `styles/`.
- `src-tauri/` — the Rust shell. `src/database.rs` opens the database and applies migrations;
  `src/store.rs` is every read and write, `src/commands.rs` wraps each as a typed Tauri command,
  `src/styles.rs` checks tracking-style settings, `src/backup.rs` makes and restores backups and
  the zip, `src/reports.rs` writes reports out safely (temp file and rename, never over a file),
  `src/updates.rs` checks for, fetches and installs updates when asked, after a backup (ADR-0034).
- `src-tauri/migrations/` — the schema, as numbered SQL files. Applied by Rust; the same files are
  tested from Node's built-in SQLite in `test/db/`.
- `scripts/` — the Linux build (`build-linux.sh`) and the AppImage's change to the Tauri 2.13
  bundler's tools in Waystone's own tools folder, and its check (`appimage-wayland.sh`,
  `docs/BUILDING.md`); the release's check of each updater file's signature against the app's key
  (`verify-updater-artifact.mjs`, plain Node, tested in `test/release/`).
- `test/` — mirrors `src/` and `app/`.

## Rules

- **The page never sends SQL.** It calls typed commands; a new need is a new command in
  `store.rs` and `commands.rs`, registered in `lib.rs` and added to `app/src/data/client.ts` (a
  test keeps the two lists equal).
- **Never edit a shipped migration.** A schema change is a new numbered file. History tables stay
  append-only: a change is a new row (ADR-0003, ADR-0005).
- **Every row that will sync has a random text ID and a device ID** (ADR-0003). Never an
  auto-increment key on synced data.
- **Logic worth testing goes in a pure module** (`src/scoring/`, `app/src/logic/`), not in a screen.
- **The scoring engine stays pure,** and every worked example in a scoring ADR has a test.
- **Never edit an expected value to match what the code produced.** Say which number disagrees and
  why; one of the two is a bug. Where an ADR's example and its rule disagree, follow the rule, test
  it, and raise the disagreement in the pull request.
- **Plain English in the interface.** Say what happened in words a person would use. No toasts.
  Icons are Lucide. In what the user reads, say "the paper", never "the page".
- **Never "weight" or "weighs" in Waystone's words:** an area has a level (Core, Important, Light).
  One exception, approved by Noah: the Quick overview table's column header, `[load.column-weight]`
  (ADR-0028's fourth-round note). `test/app/copy/no-weight.test.ts` allows that key alone.
- **A meeting ends with its report, or not at all.** Build the report first, then finish the
  meeting and keep the copy together (`finish_meeting_with_report`). A failed backup or report
  file is said quietly; it never stops the app or loses data.
- **Tests never hardcode user-facing words from `content/`.** Noah changes them in the wording
  editor at any time. Take the expected text from the content files (`copyFrom(path)(key, fill)`,
  the script and question parsers) or check structure and behavior: which key, which numbers,
  that a key exists and has words.
- **Only invented example data** in tests and fixtures. Nothing personal, ever, and no question-pool
  content outside the pool's own files (ADR-0004).
- **If an interface needs a caption explaining how to use it, fix the interface.**
- **Decide early, build late, but only for what accrues.** The real emergencies are data that never
  existed and can't be reconstructed: record it as it happens.
