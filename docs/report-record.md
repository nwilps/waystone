# The full record's layout

Every report ends with its full record (ADR-0032): a `## The full record` heading, then one fenced
block, ```` ```text ```` to ```` ``` ````. This file is its format, for whoever writes the importer.
Nothing reads it yet. Built by `app/src/logic/full-record.ts`; change the two together, and never in
a way that leaves older reports unreadable.

## General rules

- Plain text, UTF-8. Trailing spaces are trimmed from every line.
- Days are `YYYY-MM-DD`; times are local `YYYY-MM-DD HH:MM`.
- A section starts with its name alone on a line (`Areas`, `Goals`, …) and its entries are indented
  two spaces. Sections are parted by one blank line.
- Within an entry, parts are joined by ` · `. Names are padded with spaces into columns; the column
  ends at two or more spaces.
- A reason is written in brackets after what it explains: `(Knee strain in January)`. Line breaks in
  a reason or note become spaces.
- **A field's history** is its first value, then each change as ` → new on DAY (reason)`:
  `Light → Important on 2027-03-27 (I want to give it more of my time)`.
- **A lifespan** is `from DAY (reason)`, the first version's day and reason, then, if it ended,
  ` · stopped DAY (reason)` (goals and Signals), ` · retired DAY (reason)` (areas) or
  ` · set aside DAY (reason)` (stepping stones).
- Retired items are kept: the record holds everything as it stood at the meeting's end, every
  version included. Area marks (an area's own vision or marks) are left out: no longer part of the
  design.

## Lines, in order

```text
NAME · born BIRTHDAY · faith: FAITH (TRADITION)
Meeting: KIND LABEL · PERIOD-START to PERIOD-END · started START · finished FINISH
```

The first line leaves out any part not set. `FAITH` is `none`, `spiritual` or `faith`. `FINISH` is a
time alone when it is the same day as `START`. The period ends at the last day scored.

```text
Areas
  NAME  LEVEL-HISTORY · tasks PRIORITY-HISTORY · LIFESPAN[ · named NAME-HISTORY][ · focus Qn YYYY]
```

`focus` marks the plan's focus area and its quarter.

```text
Goals
  NAME  AREA  SETTINGS-HISTORY · PRIORITY-HISTORY[ · ELEVATED-HISTORY] · LIFESPAN[ · named NAME-HISTORY][ · area AREA-HISTORY]
```

Priorities are lower case. The elevated history (`elevated`, `not elevated`) appears only for a goal
that was ever Elevated. Settings are written in fixed words:

| Style | Settings |
|---|---|
| frequency | `once a week`, `twice a month`, `3 a week` |
| negative frequency | `at most 2 a week`, `none a day` |
| concrete, sessions a week | `sessions of 90 min, 4 a week`, or `500 words a week, 3 sessions a week` |
| concrete, from the onboarding | `20 km a week, 4 rides a week`, or `12 books a year` |
| vague | `3 sessions a week` |
| 1–10 rating | `rated weekly, aiming for 6, started at 4` |

```text
Signals
  NAME · LIFESPAN[ · named NAME-HISTORY]

Tasks
  TITLE  AREA  QUARTER-HISTORY · PRIORITY · STATUS[ · due DAY] · added DAY
```

A task's quarter history is `Q1 2027 → Q2 2027 on DAY (reason)`, the day it was carried. Its status
is `open`, `done DAY` or `dropped DAY (reason)`. Signals and Tasks are left out when there are none.

```text
Trajectory
  30-year vision         "TEXT-HISTORY" · LIFESPAN
  10-year mark           …
  5-year mark            …
  stone, now to 5 years  "TEXT-HISTORY" · LIFESPAN
  stone, 5 to 10 years   …
```

Texts are in double quotes; stones are listed in their order along the path, nearest first.

```text
Felt scores (entered DAY)
  Overall 66 · AREA 68 · AREA 60 "NOTE" · …
  GOAL 65 · GOAL 70 · …

Tracked scores, exact
  Overall 61.4 · AREA 72.3 · AREA – · …
  GOAL 70.0 · GOAL 84.2 (raw 125.0) · …
```

Entries wrap before 100 characters, each further line indented two spaces: the overall and area
entries first, then the goals on lines of their own. `–` is no tracked score (a watched area, or
nothing logged). `raw` is the real percentage, overflow kept (ADR-0007), when it differs. The
tracked scores are left out at the first meeting.

```text
Questions drawn: BUCKET, BUCKET, …
Memory nudges: "NUDGE" (spot N), …
```

Buckets are the question pool's `[bucket]` names, in the order drawn. A spot is the place of a memory
prompt, after question N. Either says `none` when empty.

## The daily log

Left out at the first meeting, when nothing was tracked.

```text
Daily log, 1 Jan to 27 Mar. Number = logged, - = logged zero, · = nothing logged. GOAL, GOAL in half-hours.
                J  |      |      |
Deep work       23423---·3-33-343-4--·
Reading            11-11·--11111--1
Stressful day   weekly 4 4 5 5 4
Mood            weekly 7 · 6
```

- The **ruler** line has one character a day: the month's first letter on the first day of the log
  and on each month's first day, `|` on a Monday, a space otherwise.
- **One line a goal**, its name padded to the column where the ruler starts, then one character a
  day, lined up under the ruler:
  - a digit: the count logged, or for a session goal (minutes or hours) the half-hours, or for any
    other amount the sessions' worth (at least 1); `+` above 9;
  - `-`: logged as zero, or not done;
  - `·`: nothing logged;
  - a space: the goal wasn't active that day (not yet started, or stopped). Trailing spaces are
    trimmed, so a line can be shorter than the ruler.
  - a 1–10 goal rated daily: the rating, `X` for 10.
- **A yearly report** has one block a quarter: the quarter's label (`Q1 2027`) alone on a line, then
  its ruler and its goal lines. Quarters follow the scoring's calendar weeks (`src/scoring/days.ts`).
- **Ratings come last:** each 1–10 goal rated weekly or monthly, then each Signal, as its name, then
  `weekly` (or `monthly`) and one value a calendar week from the Monday of the log's first week:
  the week's latest rating, or `·` for none.
