# Waystone

A local-first life review application: yearly and quarterly meetings, a quick daily check-in, and a
Markdown report written at the end of each meeting. See [`README.md`](README.md).

**Status: foundations.** Built: the Tauri shell with a placeholder window, the SQLite database and
its migrations (`src-tauri/`), and the scoring engine (`src/scoring/`). Not started: every real
screen. The dashboard, onboarding, meeting flow and reports are still being designed; don't build
them ahead of their design.

## The decisions

**`docs/adr/` is the source of truth.** ADR-0001 to ADR-0011 restate the decisions made with Noah on
2026-12-08. Read the ADRs your work touches, not all of them:

- Data and storage: 0001 (where data lives), 0002 (reports), 0003 (SQLite, check-ins as entries),
  0005 (dated history).
- Content: 0004 (meeting scripts and the question pool).
- Scoring: 0005, 0006 (the rollup tree), 0007 (frequency, negative frequency, calendar weeks,
  missing days), 0008 (qualitative), 0009 (1–10 goals and Signals), 0011 (tasks).
- What the user sees, and when: 0010 (the blind felt score).

A new decision gets a new ADR, numbered next, saying who decided it and when. An ADR that changes an
earlier one says so at its top, and the earlier one gets a line pointing at it.

## Branch and pull-request rules

- Every change goes through a pull request that Noah reviews and merges.
- **Agents never push to `main` and never merge into `main`.** An agent opens the pull request and
  stops there. No force-pushes, tags or releases.
- **The work is not finished until the pull request shows your last commit.** `git log
  origin/main..HEAD` says what the remote has not got.
- **CI runs the type check and the tests on every pull request.** It needs no Rust toolchain; run
  `cargo test` in `src-tauri/` yourself when you change the shell or a migration, and say so in the
  pull request.

## Commands

- `npm run app` — the app, through `tauri dev`.
- `npm test` — every TypeScript test (`vitest run`).
- `npm run typecheck` — `tsc --noEmit`.
- `cd src-tauri && cargo test` — the shell and the migration runner.

## Where things live

- `app/` — the webview: `index.html`, `src/main.ts`, and `src/style/` (all styling values in
  `tokens.css`; no component holds a literal, enforced by `test/app/no-styling-literals.test.ts`).
- `src/scoring/` — the scoring engine. Pure TypeScript: no DOM, no database, no Tauri. Every
  tunable number is a named constant in `constants.ts`. One file per tracking style in `styles/`.
- `src-tauri/` — the Rust shell. `src/database.rs` opens the database and applies migrations.
- `src-tauri/migrations/` — the schema, as numbered SQL files. Applied by Rust; the same files are
  tested from Node's built-in SQLite in `test/db/`.
- `test/` — mirrors `src/` and `app/`.

## Rules

- **Never edit a shipped migration.** A schema change is a new numbered file. History tables stay
  append-only: a change is a new row (ADR-0003, ADR-0005).
- **Every row that will sync has a random text ID and a device ID** (ADR-0003). Never an
  auto-increment key on synced data.
- **The scoring engine stays pure,** and every worked example in a scoring ADR has a test.
- **Never edit an expected value to match what the code produced.** Say which number disagrees and
  why; one of the two is a bug. Where an ADR's example and its rule disagree, follow the rule, test
  it, and raise the disagreement in the pull request.
- **Plain English in the interface.** Say what happened in words a person would use. No toasts.
  Icons are Lucide.
- **Only invented example data** in tests and fixtures. Nothing personal, ever, and no question-pool
  content outside the pool's own files (ADR-0004).
- **If an interface needs a caption explaining how to use it, fix the interface.**
- **Decide early, build late, but only for what accrues.** The real emergencies are data that never
  existed and can't be reconstructed: record it as it happens.
