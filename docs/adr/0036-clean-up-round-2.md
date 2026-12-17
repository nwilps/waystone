# Clean-up round 2: one gauge for every rating, Settings in rows, changes from today

*Asked for by Noah on 2026-12-17; built by an agent, for Noah to review. Changes ADR-0005 (outside
a meeting a change takes effect today, with no day to pick; a change to an area or a goal, and
retiring one, needs a reason; a Signal is renamed or retired with none), ADR-0023 (every felt score
is set on the hundred-bar LED gauge, the meetings' too; the old slider is gone), ADR-0006 (how much
an area's tasks matter is no longer asked; each keeps the one it has) and ADR-0035 (Settings is laid
out in rows; the early-meeting switch leaves Settings).*

*Changed by ADR-0037: Settings' forms open under what they change, a goal is added with the goal
cards, and the birthday is typed in three boxes.*

## One gauge for every rating

Every rating and every felt score is set on the one LED gauge (`ui/led-gauge.ts`), so a change to it
shows everywhere. With ten bars in three zones: every 1–10 rating, on the dashboard and in a past
day's dialog alike (a Signal, a 1–10 goal, a session's rating), and a 1–10 goal's start. With a
hundred bars, each its own colour (`feltGauge`): every felt score, at the onboarding and at every
meeting. The felt slider and the row of ten numbered buttons are gone. A gauge drawn again once its
rating is saved keeps the keyboard on it.

## Settings in rows

Every setting is a row: its name on the left, what sets it on the right, rows together on a quiet
card like Updates' (`ui/setting-row.ts`). No questions and no explainers; an icon button has no
words beside it, only its tooltip.

- **General**: Appearance (Theme: System, Light, Dark), then About you (Name, Birthday, Faith with
  three short choices, and Tradition from a dropdown while faith is picked). The onboarding still
  asks the faith question in full.
- **Areas**: a plus by the heading adds one (its name and level). Changing one asks its name, its
  level and why; retiring one asks why.
- **Goals**: a plus by the heading adds a goal or a task, picking how it is tracked. Changing a goal
  asks its name, its target, its area, its priority and why: how it is tracked can't be switched
  here, and Elevated is left as it was (both stay at meetings). Retiring a goal and dropping a task
  ask why.
- **Signals**: changing one asks only its name; retiring one asks nothing but to confirm. Neither
  asks why, here or in the shell: `signal_versions` no longer needs a reason for a retired version
  outside a meeting (migration 0008, the table made again with its rows and guards). At a meeting
  every change still needs one.
- **Reports**: Report folder, its path dimmed under it, and an icon to choose it; the backups
  folded under it in the same rows. The early-meeting switch is gone from Settings; the setting
  itself is kept.
- Stopping anything (an area, a goal, a task, a Signal) is Lucide's bookmark with a cross.

Outside a meeting every change takes effect today; there is no day to pick.

## The dashboard

- The memory of the day never scrolls: its card grows to hold a whole memory, and Signals under it
  give way.
- Add memory's field is six lines tall: a memory of 240 characters takes five there, so it never
  scrolls and its count stays clear of the words.
- No icon button on the dashboard ever takes a fill: focus given back to a plus when a dialog
  closes counts as keyboard focus once anything was typed, and the soft focus fill outranked the
  plus's own rule. Now a stronger rule keeps every dashboard icon button bare; it only brightens.
- Signals and Tasks have Today's depth of room at their foot, so a scroll chevron sits at the same
  height on every card.
- The empty Signals panel says in one line what a Signal is: the weather of your life, rated each
  day, never scored.
