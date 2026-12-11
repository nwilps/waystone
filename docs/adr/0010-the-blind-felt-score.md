# The blind felt score, and Waystone as dungeon master

*Decided 2026-12-08 with Noah. Amends ADR-0007's running progress. The felt-score scale is set by ADR-0012.*

*Changed by ADR-0023: felt scores are no longer locked as they are entered; they are drafts
until a calm screen just before the reveal, and are set on a slider.*

The current quarter's scores stay hidden until its meeting.

- **During the quarter**, each goal shows only this week's progress in plain counts ("3 of 4
  workouts", "1,200 of 2,000 words"): enough to push for an underdog finish. No percentages, goal,
  category or overall scores, and no quarter totals.
- **Past quarters and years** are fully visible once their meetings are done.
- **At the meeting** the user gives felt scores first: overall, then by category, then by goal. They
  lock and can't be changed. Only then are the tracked scores revealed beside them.

**The feel.** Like a yearly review from a boss: a little nerve-racking, hoping it's good. A good
review is a moment to be proud and look for the next step; a lower one than expected is the best
time to sit with it. Waystone is the **dungeon master** of its meetings: it reveals information
only when needed, in the order with the most narrative weight. A little meta-gaming is welcome (the
weekly counts, the underdog win-back), score-maxxing is not.

**Why.** The felt score is half of what the system measures; a live scoreboard would quietly replace
it and invite obsessing over numbers instead of doing the work. Get less impressed and more involved.

**Rejected.** Live running scores (they break the blind felt score).

## In the code

`felt_scores` rows are refused any UPDATE or DELETE by triggers, and one score per meeting per
thing is enforced by a unique index. The reveal's order, pauses and wording are the one `REVEAL`
object in `app/src/logic/reveal.ts`, tentative until seen in use: overall, then areas, then goals,
each with its gap in words, ending on the biggest gap.
