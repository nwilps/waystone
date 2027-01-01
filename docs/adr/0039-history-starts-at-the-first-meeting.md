# History starts at the first meeting's plan

*Decided 2027-01-01 by Noah; built by an agent, for Noah to review. Adds to ADR-0007 (the Thursday
rule), ADR-0011 (tasks), ADR-0012 (the onboarding) and ADR-0019 (which meetings are offered).*

**The first meeting is the start of Waystone's history.** Nothing planned in it is filed in, or
scored in, a quarter before its plan's first quarter. There is no quarter before it to track.

**The plan's first quarter** is the one the plan's first day belongs to by the Thursday rule or by
the calendar, whichever is later. The two differ only when a quarter's first days are a Friday,
Saturday or Sunday, whose week closes the quarter before. A first meeting held in December 2026
plans from January 1st, 2027, a Friday: its week is the last of Q4 2026, and its plan's first quarter
is Q1 2027. One held on January 2nd, 2027 starts with Q1 2027 too.

**What went wrong.** Up to 0.1.4 the first meeting's tasks took their quarter from January 1st by the
Thursday rule alone. In 2027 that is Q4 2026, which no meeting reviews, so they would never have
counted. The goals were right.

## What follows

- **A task** is filed in the quarter it is due in, or the current one, and never before the first
  quarter. That holds for the first meeting's tasks and for those added from the dashboard or
  Settings in the days between that meeting and the first quarter.
- **A meeting** that reviews only quarters before the first is not offered. A first meeting held
  early in December, before the 21st, used to be followed by a Q4 meeting for the old year.
- **The focus** chosen at a first meeting held on one of those January days is the first quarter's.
- **The first days of January** stay as they were: goals begin on January 1st and can be logged from
  then. In a year like 2027, January 1st to 3rd belong to no quarter Waystone scores, so what is
  logged then is kept and shown, and counts toward no score. Q1 2027 is scored from January 4th.

## Putting right what was already filed

Migration 10 does it once, by itself, the first time the new version opens, after the usual copy of
the database (ADR-0014):

- Each task planned at the first meeting and filed before the first quarter gets one new version in
  the first quarter (ADR-0005), with its why. Its words, area, priority, due date, and whether and
  when it was done stay the same.
- A dropped task is left alone: it counts nowhere, and its last version says when and why it was
  dropped.
- A focus chosen at the first meeting and filed before the first quarter is chosen again for it,
  unless that quarter already has one.
- Tasks added outside the first meeting are not moved.

A report already written is not rewritten (ADR-0002), so a first report written before this lacks
those tasks in its plan. The next report lists each move among the changes, with its why.

## In the code

- `app/src/logic/onboarding.ts`: `firstQuarterFrom` (a plan's first day) and `firstQuarter` (from
  the meetings held). `taskQuarter` in `app/src/logic/check-in.ts` takes it as its floor;
  `meetingStatus` in `app/src/logic/meetings.ts` leaves out the meetings before it.
- `src-tauri/migrations/0010_first_meeting_first_quarter.sql`: the same rule in SQL, and the repair.
  `test/db/migrations.test.ts` checks that the two agree.
