# Onboarding runs over two days: looking back, then looking forward

*Decided 2026-12-08 with Noah. Sets the felt-score scale ADR-0010 left open: 0 to 100.*

*Added to by ADR-0017: it is started from the dashboard, which a fresh install opens on.*

*Changed by ADR-0018: day two's goals are guided area by area, a load check and a review come before
the first stone, and the path is revealed as it is laid.*

*Added to by ADR-0021: the first screen also asks the faith and spirituality preference.*

*Changed by ADR-0023 (felt scores are set when the first stone is laid, on a slider), ADR-0024
(memory prompts in place of Memories), ADR-0025 (the trajectory by area, stones in two stages) and
ADR-0026 (two halves in place of two fixed days, and the screens redesigned).*

*Added to by ADR-0039: Waystone's history starts with this meeting's plan, and nothing planned in it
belongs to an earlier quarter.*

The first meeting is the onboarding, split over two days at the turn of the year.

**Day one (Dec 30): looking back.** There is no tracked data yet, so it is pure reflection. Name and
birthday come first, together. Then a short opening: what the two days are, the cairn, and the first
stone. Then the year from memory, as guided free writing saved as it is typed; then Memories, one
line per moment; then one overall felt score for the year. The day closes with a send-off and how
long the meeting took. Themes from the writing become category suggestions for day two.

**Day two (Dec 31): looking forward.**

1. Create categories, with day one's themes offered as suggestions.
2. Rate how the year felt in each category (0–100, with one optional line on why). This is the
   baseline.
3. Set each category's level (Core, Important, Light) with those scores in view.
4. The trajectory, top-down: the 30-year vision, then the 10-year and 5-year marks, then stepping
   stones.
5. Next year's goals per category, each with a tracking style.
6. The first quarter's focus.

Each step down works backward from what it leads to. The vision only needs to be rough the first
year; it is sharpened every December. The day closes with a reveal: the full path from now to 30
years, and the first stone set. The dungeon-master flavour (ADR-0010) is tentative until it is seen
built.

**Everything saves as you go,** so the user can stop and come back to the exact spot (ADR-0014).

**Felt scores are 0 to 100,** like tracked scores, and lock once entered (ADR-0010).

**Why felt category scores come before goals.** The baseline is meant to steer the focus. Rated after
goal-setting, the scores would be coloured by the new plan and turn into its justification, and by
then the user is tired.

## In the code

The steps are listed in `app/src/logic/onboarding.ts`, which also decides where to resume. The
onboarding is the first yearly meeting row; the step reached is recorded in `meeting_steps`, and
the day-one prompts are draft text files in `content/` (ADR-0004). Theme suggestions are plain
keyword matches (`app/src/logic/suggestions.ts`), with a fixed list behind them.
