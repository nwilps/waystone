# App layout: the dashboard is home, meetings get their own screen

*Decided 2026-12-08 with Noah.*

*Added to by ADR-0017: a fresh install opens on the dashboard, empty until the first meeting.*

*Added to by ADR-0024: a memory of the day on the dashboard, and a Memories pool in Past.*

*Changed by ADR-0030: the dashboard as cards filling the window, the tools as pills, and the calendar
as the quarter's three months.*

**The dashboard is the home screen:** today's check-in, goals by category with this week's plain
counts only (ADR-0010), Signals to rate, and a countdown to the next meeting. Fast and plain on
purpose.

**A check-in calendar on the dashboard (Noah).** It shows at a glance which days are fully logged,
partly logged or empty. Clicking a day opens that day's check-in in a dialog; completing it fills the
day in. It shows completeness only, never scores, and is also how missing days are backfilled
(ADR-0007).

**Meetings get their own focused screen,** where the dungeon-master pacing happens (ADR-0010).

**Dialogs for secondary things:** Settings, the Past view (earlier quarters, their scores and
reports), adding a task, and others as they come up.

**Branding.** Noah will make an ASCII "WAYSTONE" title, as in Write-ist, and it should sit well in
the layout.

**Why.** The daily screen stays quick; the drama is saved for meetings.

## In the code

`app/src/screens/dashboard.ts`. The pure parts are in `app/src/logic/`: the week's counts
(`week-counts.ts`), the calendar's day states (`calendar.ts`) and the countdown (`countdown.ts`).
The title's place is marked in `app/src/ui/title.ts`.
