# The trajectory by area, and stepping stones in two stages

*Decided 2026-12-10 by Noah, from the onboarding's dry run. Changes ADR-0012's trajectory (one
vision, one 10-year and one 5-year mark, stepping stones to the 5-year mark).*

*Changed by ADR-0028: the stages run in time, now to five years first, then five to ten. Noted
2026-12-14: the vision and each mark are one field again; see the note at the end.*

**A line per area.** The 30-year vision and the 10-year and 5-year marks each keep one whole-life
line, and under it an optional line for each area. Core areas' fields show, Important ones' show
with a lighter prompt, and Light ones' are folded under "Add a line for {area}?". None is
required. The review, the path revealed with the first stone, and the report show the area lines
under the whole-life ones.

**Two stages of stepping stones, worked backwards.** First "Five to ten years", between the 5-year
and 10-year marks, then "Now to five years", from today to the 5-year mark. Each stage holds three
stones at most, and fewer is fine. The stones are framed around the biggest areas of life (the Core
areas are named on the screen). An explainer with a small picture of the path comes before them.
The goals' pages quote the nearest stepping stone.

**Why.** A plan for every area deserves a line for each, without making any of them a chore; and
"three per stage" gives the stones a shape. Deciding this now, in one migration, records data that
couldn't be rebuilt later ("decide early, build late, but only for what accrues").

## In the code

- Migration 0007: `trajectory_items` gains an optional `category_id` and a `stage` (`near` or
  `far`); every existing stone becomes `near` (they led to the 5-year mark). The "one each" index
  becomes one per kind and area. A trigger refuses a stone without a stage, and a fourth live stone
  in a stage; an edit to a stone already live is never refused, so older data with more stones
  stays valid.
- `save_trajectory_version` takes `categoryId` and `stage`; a vision or mark is found by kind and
  area.
- `app/src/logic/trajectory.ts`: the lines by area, the stones by stage, `STONES_PER_STAGE`.
  `app/src/screens/shared-steps.ts`: `trajectoryStep`, `stonesStep`.

## Note, 2026-12-14: one field for each mark

Decided by Noah. The vision and the 10-year and 5-year marks are each one field again, at the
onboarding and at a meeting, growing as it is written; no lines by area are asked for. At the foot of
each is a small line drawing, a set: the far horizon, a mountain range, a ridge just ahead
(`ui/scenes.ts`, a first try). The stepping-stones step and the direction lose the path picture.

Nothing is migrated. A line kept for an area before then shows in the one field, under the
whole-life words, as "{area}: {words}" (`trajectory.area-line`), so nothing written is lost. Left
as it is, the data stays as it is, and the review and the report still list the area lines. Once
the field's words are changed, they are saved as the whole-life line and the areas' own lines are
set aside, with the meeting's reason, or as setup at the onboarding (`wholeMark` in
`logic/trajectory.ts`). The schema still allows a line per area; nothing new writes one.
