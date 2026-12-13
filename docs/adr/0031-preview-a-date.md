# Preview a date

*Asked for by Noah on 2026-12-13; built by an agent, for Noah to review. Temporary: it is there
while the goals haven't started, and goes once seeing them on their own days is enough. Adds to
ADR-0016 (the day ends at local midnight: the previewed day is a stand-in for that day).*

*Changed by Noah on 2026-12-13, the same day: **dev mode only.** The control moved out of the
ordinary Settings sections into the dev tools of ADR-0022, and no build for real use can preview a
day. See "Dev mode only" below.*

**Why.** Noah's goals start on 1 January 2027. Until then the dashboard only says when they will
start, so there is no way to see how they will look on a real day.

## What it does

In dev mode, Settings' **Dev** section holds **Preview a date**: a date, **Preview this day**,
and, while previewing, **Back to today**. Waystone then acts as if today were that day: the dashboard, the check-in, the
calendar, the countdown, the memory of the day, the Past view and anything else that asks what
today is. Under the title a quiet line says which day is previewed, with **Back to today** beside
it. No toasts.

## Dev mode only

Dev mode is decided one way, as for every dev tool (ADR-0022): `import.meta.env.DEV` on the page,
and the shell's `dev_status` saying on (a debug build started with `npm run app:dev`).

- The control is drawn by `app/src/dev/preview.ts`, inside `devSettingsSection`
  (`app/src/dev/dev-menu.ts`), only once `dev_status` says on. Outside dev mode Settings has no
  trace of it.
- `app/src/logic/today.ts` ignores a preview unless `import.meta.env.DEV`: `setPreviewDate` does
  nothing, `previewDate()` is null, and `currentDay()` is the real day. The note under the
  dashboard's title and the data client's refusal are behind the same check.
- In a build for real use `import.meta.env.DEV` is the constant `false`, so the control, the note
  and the refusal are left out of the build altogether (`test/app/dev/release.test.ts` builds it
  and looks). Its words stay in `content/interface/everyday.txt`, under `dev.preview*` keys, as
  drafts.

## One clock

`currentDay()` in `app/src/logic/today.ts` is the only answer to "what is today": the previewed
day if there is one, else the local day. No screen reads the real clock for today. Turning a
stored moment into its day (`localDay(new Date(meeting.startedAt))`) is not asking for today and is
unchanged. The pure logic modules still take today as an argument.

## Kept nowhere

The previewed day is a variable in memory. It is never written to the database, a file, settings,
localStorage or sessionStorage, so closing Waystone ends it, and a fresh start never has one.

## Nothing done on a previewed day is kept

Real data must never hold records dated on a day that hasn't happened. While a day is previewed:

- The data client (`app/src/data/client.ts`, the only way to the shell) sends only commands that
  read: `get_*`, `list_*`, `dev_status`, `dev_read_content`, and `open_data_folder`. Every other
  command, a new one included, is refused before it reaches the shell, with words saying why
  (`dev.preview-not-kept`), shown where that screen shows a problem.
- The dashboard only looks: no button starts or carries on a meeting, skips one or adds a task,
  and the check-in (on the dashboard and in the calendar's dialog) can't be changed.

Back to today sends everything again, as before.

## Removing it

Delete `app/src/dev/preview.ts` and `test/app/preview.test.ts`; the line marked `DEV-TOOLS
(ADR-0031)` in `app/src/screens/dashboard.ts` and its import; `previewControl` in
`devSettingsSection`; the preview's `PREVIEW` check in `test/app/dev/release.test.ts`; the
`.preview-note` rule in `app/src/dev/dev.css`; the `dev.preview*` words in
`content/interface/everyday.txt` and `test/app/copy/everyday.test.ts`; and in
`app/src/data/client.ts` the refusal, `onlyReads` and `PreviewRefusal`. In `today.ts`,
`currentDay()` stays the one clock, returning the local day; the preview's variable and functions
go, with the dashboard's and check-in's `isPreviewing()` checks.
