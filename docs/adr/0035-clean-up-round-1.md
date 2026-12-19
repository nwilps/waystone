# Clean-up round 1: dialogs, Settings by section, adding from the dashboard, quiet hovers

*Asked for by Noah on 2026-12-16; built by an agent, for Noah to review. Changes ADR-0015 (Settings
is laid out by section; Past is greyed out for now) and ADR-0026 (the Signals offer at the first
check-in is gone: the empty Signals panel holds a short note and its plus).*

*Changed by ADR-0036: Settings is laid out in rows, and the early-meeting switch leaves it.
Changed by ADR-0038: Add task asks no area (a task goes in the Tasks area) and takes its date in
three boxes.*

## Dialogs

A click on the empty space around any dialog closes it, as Escape does, and what was typed and not
saved goes with it. The press and the release must both be out there, so the click that opened it,
a drag out of a field, or a pick from an open dropdown never closes it (`ui/dialog.ts`).

Add memory and Add task are small dialogs: no title, no close button, no frame around the fields,
the dialog fitted snugly to them, and Save on the right in the meeting's green (darker at rest, the
full green on hover). Add memory asks in its one line, then the field, then the year, this year to
start. Add task asks for its words, its area and an optional due date, says that no date means the
end of the quarter, and starts the task at Low priority, changed later in Settings ▸ Goals.

## Settings

Its sections run down the left, the one picked on the right: General (name, birthday, appearance,
the faith preference), Areas, Goals (each area's goals, then its open tasks with their priority and
a way to drop one), Signals, Reports (the folder, the early-meeting switch, and the backups folded
away), and, apart at the foot of the list, Updates. The dev tools' section is listed only while they
are on. Before the first meeting, Areas, Goals and Signals say they are set up there.

Updates says "You are up to date" with this copy's version dimmed beside it, and its other words are
plainer.

## The dashboard

- **Signals** are added with no dialog: the panel's plus gives way to a small field under the
  heading; Enter or its own plus keeps the Signal, Escape or a click elsewhere lets it go. Settings ▸
  Signals uses the same field. Adding one still answers the first check-in's offer.
- **Past** is greyed out for now.
- **Quiet icons** (the panels' plus, the pills, the quarter's arrows) brighten on hover or keyboard
  focus, with no fill and no shape around them, so focus given back after a dialog leaves no square.
- **The calendar's days** lift their own colour on hover: a logged day's green, a partly logged
  day's gold, an empty day's paper; today's ring takes the accent's hover.
- **Between a meeting and the day its plan begins**, Today says so in its top-right corner. At the
  first meeting its goals are shown greyed, nothing to press ("The quarter begins on …"); after a
  later meeting the plan still running stays live ("Your new plan begins …"), `planAhead` in
  `logic/meetings.ts`.
