# Preview a date

*Asked for by Noah on 2026-12-13; built by an agent, for Noah to review. Temporary: it is there
while the goals haven't started, and goes once seeing them on their own days is enough. Adds to
ADR-0016 (the day ends at local midnight: the previewed day is a stand-in for that day).*

**Why.** Noah's goals start on 1 January 2027. Until then the dashboard only says when they will
start, so there is no way to see how they will look on a real day.

## What it does

Settings has a section, **Preview a date**: a date, **Preview this day**, and, while previewing,
**Back to today**. Waystone then acts as if today were that day: the dashboard, the check-in, the
calendar, the countdown, the memory of the day, the Past view and anything else that asks what
today is. Under the title a quiet line says which day is previewed, with **Back to today** beside
it. No toasts.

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
  (`preview.not-saved`), shown where that screen shows a problem.
- The dashboard only looks: no button starts or carries on a meeting, skips one or adds a task,
  and the check-in (on the dashboard and in the calendar's dialog) can't be changed.

Back to today sends everything again, as before.
