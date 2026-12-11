# The onboarding starts small

*Decided 2026-12-09 with Noah. Changes ADR-0018: the goals suggested per area, the load check's
tone and thresholds, and how an area with no goals is shown.*

*Changed by ADR-0026: "No goal here yet" is the "Just watch it for now" card, and four to six
areas is the suggestion.*

**Not every area needs a goal to start.** The areas step and the guided goals say so plainly: an
area can have no goals at all and simply be watched for a quarter. Each area's goals page has a "No
goal here yet" button, shown while the area has none, which moves on to the next area the way
Continue does, and nothing more is said about it.

**One goal an area, not one to three.** The guided goals suggest pulling one goal out of the
free-write. More can still be added; past one, the quiet line says fewer tends to last and more can
come at each quarterly meeting.

**The load check is encouragement, not a warning.** It says to start small and let the plan build
over time, because more can be added at every quarterly meeting: "You've set 14 goals across 6
areas. That's a lot to start with. Plans that start small tend to last: you could keep the few that
matter most now. You can add more at each quarterly meeting." A plan with watched areas, or no goals
at all, is called a good start. It still never blocks, and "Keep them all" still carries on. To fit
one goal an area, its thresholds come down: it suggests starting smaller at a weighted 8 (from 12),
at more than 3 goals in one area (from 4), and at more than 1 in a Light area (from 2). They stay in
`LOAD`, to tune.

**A watched area is never an error or a bad score.** It has no tracked score, which the rollup
already leaves out of the overall (ADR-0006), so it can't pull a score down or make one undefined.
The review shows it as "watching this quarter"; the reveal and the report say "Watched, with no
goals: nothing to track, and that's fine." in place of a gap, and the report's plan says "No goals
yet: watching it this quarter." It still gets a felt score, at the onboarding and at each meeting.

**Why.** Overcommitting in the first quarter is the likeliest way to fall off (ADR-0018). Starting
with one goal, or none, in an area and adding at each quarterly is a plan that builds instead of one
that is trimmed after it fails.

## In the code

- `app/src/logic/guided-goals.ts`: `GOALS_PER_AREA.suggested`, `goalCountWords`, `NO_GOAL_YET`,
  `WATCHING`.
- `app/src/logic/load.ts`: the new words and thresholds in `LOAD`.
- `app/src/logic/period-scores.ts`: `isWatched`. `app/src/logic/reveal.ts`: `WATCHED_WORDS` and
  `ALL_WATCHED_WORDS`, used by the reveal and the report.
