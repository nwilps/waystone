# Smaller decisions, settled together

*Decided 2026-12-08 with Noah. Corrects ADR-0008's second worked example.*

*Added to by ADR-0019: a meeting whose window passes waits until it is held or skipped.*

**Totals and backfill.** Totals are always computed from the log, never stored. Any past day can be
filled in: the entry is dated for that day and also records when it was written. Reviewing
performance through the calendar's day-by-day dialogs is deliberately clunky, which protects the
meeting's surprise (ADR-0010).

**The questionnaire.** Solo, it can be done right before the meeting or as the meeting's first step.
*Later idea (Noah):* shared meetings with a partner or spouse, where each fills in the questionnaire
beforehand and the meeting opens by discussing each other's answers, to open up and build
willingness to listen and collaborate.

**The trajectory** is stored in the database, and every change is dated with a reason (ADR-0005). A
visualisation comes much later.

**Random questions** are drawn from that meeting type's pool, avoiding recent repeats; the draw is
saved when the meeting starts (ADR-0004). The pool may grow to a few hundred questions.

**The day ends at local midnight.** No setting.

**The cairn** is a stacked-stones icon for now, to be refined. Every meeting lays a stone: yearly
stones are large, quarterly ones small. A cairn-shaped history view comes later.

**Platforms.** Linux first; Windows and Mac later, with no rush.

**Time capsule.** Not in the first version unless it's cheap; the database leaves room to add it.

**Name and birthday** are asked together at the very start and kept in the app's settings. The
dashboard greets the user by name ("Welcome, Sam!"). Reports show ages at milestones, never the
birth date.

**ADR-0008's example, corrected.** Against 4 × 500 words a week, four 200-word sessions score 40
(consistency 40, weekly pool 800 of 2,000 = 40), not 55. Extra words always count toward the weekly
total.

## In the code

- A check-in for a past day is a new row with that `day` and the moment it was written in
  `logged_at` (ADR-0003); the calendar dialog is that path.
- Name and birthday are `profile_entries` rows, which travel with the rest of the data. The newest
  per key wins.
- Time-capsule questions will get their own table in a later migration. Meeting answers are keyed by
  their prompt's text and bucket, so new kinds of question need no change to them.
- The concrete-qualitative test asserts 40 (`test/scoring/qualitative.test.ts`).
