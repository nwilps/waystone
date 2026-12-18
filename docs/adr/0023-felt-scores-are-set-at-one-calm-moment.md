# Felt scores are set at one calm moment, not locked as they are entered

*Decided 2026-12-10 by Noah, from the onboarding's dry run. Changes ADR-0010 (felt scores lock once
entered) and ADR-0012 (felt scores lock once entered; a number field).*

*Changed by ADR-0036: every felt score, the meetings' too, is set on the hundred-bar LED gauge;
the slider is gone.*

**No "lock it in".** A felt score is no longer locked the moment it is typed. Nothing anywhere
says "lock": no button, no line, no "once it's in, it stays". In Noah's words, it will lock on its
own, later, when it needs to.

**Where it is set for good.**

- **At the onboarding,** felt scores (the year's, and each area's) stay changeable until "Lay the
  first stone". The review shows them, each with an Edit button, and says quietly beside the last
  button: "Your felt scores settle when the stone is laid." The onboarding has no reveal to protect.
- **At a quarterly or yearly meeting,** felt scores are drafts until a calm screen just before the
  reveal: "Take a breath. Your felt scores are as you left them, and you can still go back and
  change any of them. When you go on, they are set for good, and Waystone shows what you tracked
  beside them." Going on sets them, all together, and only then does the reveal play. That is the
  only point where they lock, so ADR-0010's promise holds where it matters: no tracked score is
  ever seen before the felt ones are set.

**The slider.** A felt score is set on one shared slider, everywhere, the year's included: wide and
analogue, like tuning an old radio. No number while it moves; a word under it that shifts
(rough, mixed, steady, good, bright); soft detents every ten; a small number once it is let go;
the arrow keys move it by one, Page Up and Down by ten. Untouched, it has no thumb at all. Each
area gets its own screen. The full visual design waits for a style session.

**Why.** "Lock it in" put pressure on a choice meant to come from feeling, not analysis, and a
number field made it feel like a form. Setting the scores at one calm moment keeps the blind felt
score honest without the pressure.

## In the code

- Drafts: the `drafts` table (ADR-0014), keys `felt:<meetingId>:overall`,
  `felt:<meetingId>:category:<id>`, `felt:<meetingId>:goal:<id>`, each a small JSON score and note.
  `app/src/logic/felt.ts`: the keys, the slider's words and detents, which drafts to commit.
- `commit_felt_scores` in `src-tauri/src/store.rs`: writes every draft not already set to
  `felt_scores` and clears the meeting's felt drafts, in one transaction. The triggers that refuse
  any change to `felt_scores` are unchanged: a score is still never altered once set.
- `app/src/ui/felt-slider.ts`: the slider. `app/src/screens/meeting.ts`: the `commit` step.
  `app/src/screens/onboarding.ts`: `commitFelt` as the first stone is laid.
- A felt score set before this decision shows where it was set, and can't be moved.

## Note, 2026-12-14: the onboarding's felt scores on the LED gauge

Decided by Noah. At the onboarding, how the year felt and how each area felt are set on the
Signals' LED gauge with a hundred bars, 1 to 100 (`feltGauge` in `ui/felt-slider.ts`), instead of
the slider; nothing else about setting them changes. Each bar is its own colour: red up to 25,
orange to 50, yellow to 75, green to 100, blended red to orange across 15–35, orange to yellow
across 40–60, yellow to green across 65–85; below 15 the red darkens toward a dried-blood red at 1,
above 85 the green deepens toward an emerald at 100. The colours are tokens for each theme; which
two a value sits between is `logic/felt-colour.ts`. Page Up and Down move by ten.

Scores are kept as before, 0 to 100, so nothing is migrated: the report and the reveal read them as
they did. A 0 set on the old slider shows at 1 on the gauge, and stays 0 unless it is moved. The
meetings' felt scores are still on the slider.
