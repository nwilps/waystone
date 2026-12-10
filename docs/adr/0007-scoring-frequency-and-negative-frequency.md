# Scoring frequency and negative-frequency goals

*Decided 2026-12-08 with Noah. The live progress rule is amended by ADR-0010.*

**Consistency first, volume wins some back.** Consistency is the main measure. Volume across the
quarter can win back half of what consistency lost: final = consistency + ½ × (volume −
consistency), only when volume is higher. The ½ is a starting value.

**Frequency (good habits).** The goal is X times a day, week or month; the user checks yes or no each
day. Each period scores the share of its target hit (3 of 4 = 75). Consistency is the average of the
period scores, each capped at 100. Volume is the quarter's total against the quarter's target (4 a
week over 13 weeks = 52), capped at 100. Consistency 69 with volume 94 gives 81.5.

**Overflow.** A goal records and shows its real percentage above 100, but nothing over 100 counts
toward other periods, the category or the overall score. Meetings flag goals that sit over 100 for
most of a quarter as possibly set too low.

**Negative frequency (bad habits).** The user sets one limit per day, week, month or quarter (2 sodas
a week; 1 ice cream a month; it can be 0) and logs a count each day. Each period: within the limit =
100, double the limit = 0, and beyond that evenly negative down to a floor of −100 (2-a-week limit: 3
→ 50, 4 → 0, 5 → −50, 6+ → −100). A limit of 0 counts as 1 for the arithmetic (1 slip → 0, 2+ →
−100). Negative scores pull down the category and overall scores. Volume is the quarter's total
against its allowance, scored the same way, winning back half the gap. Each period starts fresh.

**Why the floor and the win-back.** To avoid the abstinence violation effect ("I've already ruined
it, so why stop"). A bad week hurts, but the next week is always worth fighting for.

**Calendar periods.** Weeks are calendar weeks, Monday to Sunday. A week belongs to the month,
quarter or year that holds its Thursday, so no week is split.

**Missing days (every style).** A day with no check-in is unknown: not zero, not perfect. It is left
out of the score and flagged so the user can backfill it.

**Rejected.** A limit plus a separate "bad" number; counting clean days (easy to game with binges);
unbounded negative scores (spiral risk); partial credit only per week, or pass/fail weeks only.

## In the code

`src/scoring/styles/frequency.ts` and `negative-frequency.ts`. A period with unknown days has its
target (or limit) shrunk to its known days: a week with 5 of 7 days known has a target of 4 × 5⁄7.
Under the Thursday rule some quarters have 12 or 14 weeks; Q1 2027 runs Jan 4 to Mar 28 (12 weeks).
