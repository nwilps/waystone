# Before the Mac: the identifier, the Tasks area, memories in Settings, and an app's manners

*Asked for by Noah on 2026-12-19; built by an agent, for Noah to review. Changes ADR-0001 and
ADR-0034 (the data folder's name), ADR-0011 (a task can belong to the Tasks area), ADR-0024
(memories are changed, kept out of the memory of the day and retired in Settings) and ADR-0035
(Add task asks no area, and takes its date in three boxes).*

## The identifier, and the data folder

The bundle identifier is `com.waystone.app` (it was `com.nwilps.waystone`), so the data folder
is named that on every system (`docs/RELEASING.md`). On its first launch, a version with the new
identifier moves everything from the old folder, a sibling of the new one, into it
(`database::carry_over`), but only when the new folder holds no database and the old one does.
Things are moved, never copied, and nothing already in the new folder is replaced. If the move
can't be finished, Waystone opens the old folder as it is, so nobody ever opens it to an empty
database while their data sits beside it.

## The Tasks area

A task added from the dashboard belongs to no area of yours: it goes in the **Tasks area**,
Waystone's own (`app/src/logic/tasks-area.ts`, migration 9).

- It is a category with a fixed ID, `tasks`, and a fixed device, `waystone`, made identically by
  every database, so two devices never disagree about it (the one exception to random IDs, ADR-0003).
  Its moments are in 1900, before any real data, so it stood at every reveal already taken, and
  resetting the newest meeting (DEV-TOOLS) never removes it; emptying everything puts it back.
- It is **Light, for good**: triggers refuse any new version of it, any goal in it, a felt score
  for it, the focus, and a trajectory line.
- It is **never one of your areas**. The data client's `listCategories` leaves it out, so Settings
  ▸ Areas, the onboarding, the goal forms, the focus and the trajectory never see it;
  `listAllCategories` has it, last, for scoring, the dashboard's tasks and editing a task.
- The one place it is offered is **editing a task**, as "Generic", beside your areas.
- **At a meeting** it is scored like any area: Light, from its tasks line alone (ADR-0006,
  ADR-0011). It has **no felt score**: it is never asked one, and the reveal and the report show a
  dash and say there is none to set it against. With no generic task in the period it is **left
  out entirely**: not in the reveal, the report's scores, its plan or its full record.
- On the dashboard its tasks show under "Generic"; in Settings ▸ Goals, under **Tasks**, after
  your areas.

**Add task** asks only the task's words and an optional due date, typed in the three boxes every
date uses (`ui/date-boxes.ts`); half a date is said quietly. It starts at Low, in the Tasks area.

**Every task in Settings ▸ Goals** has the pencil and the bookmark: the pencil opens a form under
it with its words, its priority and its area ("Generic" for the Tasks area), with no why asked; the
bookmark drops it, with why, as before.

## Memories in Settings

Settings ▸ **Memories** sits between Signals and Reports. It lists every memory not retired, by
year, the newest first, each on one line that fades out before its buttons. The plus by the
heading adds one. Each row has three icon buttons, in this order:

1. **Change** (the pencil): the Add memory form, right under the row, its words and year. A
   meeting's memory can be changed after the meeting too; the report written then keeps the words
   as they were (ADR-0002). No why is asked.
2. **The eye**: open while the memory can be the memory of the day, closed while it is kept out.
   It changes at once. The flag is the one kept since migration 6; every memory starts in, as all
   have been since 2026-12-14.
3. **Retire** (the bookmark with a cross): a form under the row, with an optional why. A retired
   memory is kept, and stays in the reports already written; it is no longer shown in Settings,
   Past or the memory of the day. A meeting's memory is still never deleted.

## Smaller things

- **Small to big, left to right.** Levels read Light · Important · Core and priorities Low ·
  Medium · High wherever they are picked side by side. Order what matters keeps its groups top to
  bottom, High first, since it is a list, not a row.
- **No system right-click menu** anywhere in the window; Waystone's own menu (clearing a day's
  entry) still opens where it has one.
- **No selecting words** by a stray drag or double-click, except in a field.
- **Delete or Backspace clears a focused gauge** (a Signal, a 1–10 goal, a session's rating, a
  felt score, a 1–10 goal's start); both, since a Mac's Delete key arrives as Backspace. A gauge
  is no longer cleared from a right-click menu.
- **A dialog's close button** is never focused when the dialog opens, and never takes a fill, at
  rest, on hover or with focus: it only brightens.
