# The onboarding, round 2: goal cards, rating targets, merged screens

*Decided 2026-12-11 by Noah, grilled from his notes on the redesigned onboarding (ADR-0026). Changes
ADR-0026 (the goals step, the halfway point and the second half, levels explained, the stones'
order, the goal kinds), ADR-0025 (which stage comes first), ADR-0018 (priority asked on the goals
step) and ADR-0009 (a 1–10 goal keeps its starting rating). The Areas screen's look, the slider and
the wording are deferred (the end of this ADR).*

*Noted 2026-12-14: the goals screen reworked from Noah's notes, and a visual round on the rest of
the meeting. See the notes at the end, and ADR-0030's third-round note.*

**Six goal cards, always in this order.** Each has a plain name, one example and a Lucide icon, and
sets one tracking style; no style's own name is shown. Do it often (frequency), "Gym 3 times a
week"; Do it less (negative frequency), "No more than 2 takeout meals a week"; Hit a number
(concrete), "500 words a session, 4 days a week"; Show up, then rate it (vague), "Guitar 3 times a
week, rating how each session felt"; Rate how I did (1–10, daily or weekly), "How well I handled
conflict this week"; Just get it done (a one-off task), "Renew my passport". A card's example never
sounds like a Signal (calm, mood, energy): those are noticed, not worked on (ADR-0009).

**The goals, one screen an area.** At the top, one optional field picturing the area; below, its
goals. To add one: type one sentence, pick a card, and only that card's one or two blanks slide in
as a fill-in sentence with sensible defaults ("Gym [3] times a [week]"), with what scoring 100
would take under it. No dialog, no wall of dropdowns, no area selector, no priority and no Elevate
here. A kept goal becomes a small row that can be changed in place (its card too: a goal changed to
"Just get it done" becomes a task, and back) or removed, and another can be added. Out-of-range
numbers are corrected quietly. A sentence typed and not kept is said before moving on, never
dropped. An area with none is watched (ADR-0020); one goal is still the suggestion, and there is no
hard maximum.

**Rate how I did: a target from where you start.** The card asks "Where would you put yourself
right now, from 1 to 10?", optional. The target is that plus two, at most 10; skipped, a quiet 8.
The starting rating is kept on the goal (`start` in its settings) for display only: the score is
always against the target, never on improvement. At each quarterly meeting, after the tasks, a step
asks of each 1–10 goal the next quarter carries whether its target still fits: keep it, or move it
one up or down, with a reason for a change, saved as a goal version from the next quarter like any
change at a meeting (ADR-0005). The step is only there when there is such a goal. Where a goal is
reviewed, and in the report's plan, a growth line says how far it has come: "You started at 4;
lately you've been around 6" (the average of its ratings over the last four weeks, rounded).

**Order what matters, then Elevate a goal.** Two optional screens after the focus. Order what
matters: every goal in High, Medium or Low, all Medium to start, dragged between the groups or
moved a group at a time with its own buttons (so it works from the keyboard). Elevate a goal: framed
as "You don't need to do this", at most one, with "No, leave them as they are" chosen until another
is. Both save where they always did: the goal's priority and its elevated flag, in a new version.
Then the load check, the review (with a section for each, and Edit buttons) and the first stone.

**The halfway point and the second half are one screen.** You're halfway; a suggestion to step away
(stretch, sleep on it, come back); one line on what the second half holds (areas, direction,
goals); one button, "Begin the second half". An onboarding left here reopens here, and coming back
to it says "Welcome back", so it is the welcome back too.

**Levels, explained, joins the levels.** A couple of warm lines at the top ("Some parts of life
matter more to you than others right now"), saying plainly that areas marked more important count
more toward your scores; Core, Important or Light for each area with a quiet hint under each; the
longer explanation in the glossary's reminder for "level", underlined on that screen. The word
"weight" is never shown.

**Stepping stones in time.** Now to five years first, then five to ten. "What a stepping stone is"
explains through the path (you pictured where you'll be; stones are the few big moments that must
happen on the way) with one invented worked example, a 10-year vision of a small bakery and two
stones toward it. Each stone screen quotes the mark it leads to at the top: both marks are written
before the stones, so the order of the trajectory steps stays as it was; a mark left empty is said
plainly. Each field has a short example under it. Still three at most a stage. The yearly meeting
follows the same order.

**Toward ten years, toward five years** quote the line written one step before (the vision, the
10-year mark), with a little more guidance; left unwritten, a line says that is fine.

**What a goal is.** One line on what a goal is; the rest on how Waystone handles goals: it lives in
an area, you check in as you go, it shapes the area's score, and next you pick how each is tracked
from the cards.

**Why.** The second look found the goals step still a form, priority and Elevate asked before a
person had a plan to rank, two resting screens in a row, an explanation screen with nothing to do,
and stones asked backwards in time. A starting rating makes a 1–10 target mean something without
turning the score into a measure of improvement.

**An old run carries on.** `second-half` and `day-two` carry on at `halfway`, `levels-intro` at
`levels`, `stepping-stones` at `stones-near`, and `goals` at `area-goals`, on the same area: the
old two pages an area (picture, then goal) map to one (`floor(page / 2)`). Goals set before this
have no starting rating and stay valid; nothing is migrated.

## In the code

- `app/src/logic/guided-goals.ts`: `GOAL_CARDS` (replaces `GOAL_KINDS` and `priorityQuestion`),
  `cardDefaults`, `cardGoal`, `cardOf`, `targetWords`. `app/src/logic/rating-goals.ts`: the target
  (`RATING_TARGET`, `ratingTarget`, `ratingConfig`), the quarterly check (`targetChoices`,
  `retarget`, `ratedGoalsAt`, `targetChange`) and the growth line (`recentRatings`, `growthWords`).
  `app/src/logic/order.ts`: the groups and the one elevated goal.
- `app/src/logic/onboarding.ts`: the steps, `RENAMED` and `RENAMED_PAGES`. `app/src/logic/meetings.ts`:
  the `targets` step. `app/src/logic/glossary.ts`: `LINKED_WHERE_TAUGHT`.
- `app/src/screens/onboarding.ts` (`areaGoalsPage`, `orderPage`, `elevatePage`, `halfwayPage`,
  `towardPage`), `shared-steps.ts` (stone examples, a missing mark), `meeting.ts` (`targetsPage`),
  `report-writer.ts` and `logic/report.ts` (the growth line).
- `src/scoring/types.ts` (`RatingConfig.start`) and `src-tauri/src/styles.rs`, which accepts an
  optional whole `start` from 1 to 10.
- The words: `content/interface/onboarding.txt`, `meetings.txt` and `shared.txt`,
  `content/onboarding/script.txt`, `content/meetings/quarterly-script.txt`, `content/glossary.txt`.
  All drafts. The flow map and the wording editor's screens list the new and merged steps.

## Deferred

The noisy Areas screen waits for the visual pass, and the slider for its own design session. Every
word here waits for Noah's pass in the wording editor. Adding a 1–10 goal in Settings or the plan
editor still types its target directly: the starting-rating question is the onboarding's.

## Note, 2026-12-14: the goals screen reworked

*Decided by Noah, 2026-12-14, from his notes on the goals screen.* Signal over noise.

- **Less on the screen.** The open question at the top ("Picture the end of…") and its field go,
  with the hints, the goal-count lines, the cards' examples, the script's line, and every
  "100 = …" line on this screen (the review and the goal form in Settings still say it). Scoring
  is unchanged by this.
- **The cards: one column, short rows the full width.** Opening one shows, beneath it, the goal's
  name and that card's blanks; one is open at a time. The name moves into the open card; there is
  no sentence field above the cards. A goal is kept with a plus icon, labelled for screen readers.
- **Do it often** can count by the quarter too (`FrequencyConfig.per`, as a limit already could).
- **Hit a number** is "[amount] [unit] per [session, day, week, month, quarter]". Per session, a
  second line asks "[count] [sessions] a [day, week, month, quarter]", what a session is called
  being the user's own word, for display only. Per period, the goal is a total for that period in
  any number of sessions, scored on the pooled amount alone (no per-session share). A check-in is
  one amount a day, so a period holds no more sessions than it has days. Goals saved as sessions a
  week (`sessionsPerWeek`) keep their shape and score exactly as before; nothing is migrated.
- **Rate how I did** is rated daily, weekly or monthly. Where you are now is set on the Signals'
  LED gauge, from 6; the target is two above it, at most 10, and no longer said on this screen.
- **Just get it done** takes its date typed like the birth date, DD/MM/YYYY; one quiet line says
  the default is the end of the quarter, hidden while a date is typed. A goal like "lose 15 pounds"
  is a one-off here: no new card.
- In the code: `guided-goals.ts` (`CARD_PERIODS`, `SESSION_PERIODS`, `MOST_SESSIONS`, `CADENCES`,
  `RATING_START`), `onboarding.ts` (`areaGoalsPage`, `cardBlanks`, `dateBoxes`), `birth-date.ts`
  (`parseDueDate`), `src/scoring/types.ts` and `styles/qualitative.ts` (`concretePlan`),
  `styles/rating.ts`, `src-tauri/src/styles.rs`; the monthly rating in the check-in, the calendar
  and the week's counts. The goal form in Settings still sets a number goal as sessions a week.

## Note, 2026-12-14: a visual round on the meeting

From Noah's notes, slide by slide. The faith question, the cairn, the area levels, the goals and the
quarter's focus are left as they were, for later.

- **Across the meeting** (and every meeting, since they share `stepper.ts`): Leave for now is an
  icon alone (Lucide square-arrow-left-exit) in the screen's top left corner, outside the card.
  Back and Continue are arrows only, with their words kept for a screen reader; a Continue with its
  own words (Begin, This feels right, Lay the first stone, Back to the review) keeps them. Enter in
  a one-line field goes on to the next empty text field, or Continues in the last one or when none
  is left empty (`enterMove` in `logic/keys.ts`). Before this nothing handled Enter at all: the
  stepper only listened for the arrows, and in a field outside a form Enter does nothing. An input
  method's own Enter (`isComposing`, key code 229), a held key, a key already handled and any
  modifier are left alone. In a form's field with words in it (adding an area, keeping a goal),
  Enter is still the form's.
- **Memories:** no title, no nudge, no Skip this one: going on with nothing written is passing it
  by, and nothing empty is ever kept. The only words are the script's one line. The field is just
  big enough for a sentence, with a dim count, "42/240", in its corner. No "Not on the dashboard":
  every memory can be the memory of the day, older ones kept off it included (ADR-0024's note).
- **How the year felt, and each area:** on the LED gauge with a hundred bars, 1 to 100, coloured by
  value (ADR-0023's note).
- **Your areas:** no splitting or combining, and no line about it; areas are typed, added and
  removed. Add is a plus alone. Areas combined before keep their record: the retired one stays
  retired. `logic/merge.ts` is gone.
- **Direction and Stepping stones:** no picture. **The two stages of stones:** no stone icons.
- **The vision and the 10-year and 5-year marks:** one field each, with a picture at the foot
  (ADR-0025's note).

## Note, 2026-12-14: the third round

From Noah's third set of notes; the look is in ADR-0030's note of the same day. In this meeting:
no "Take your time" line on the first reflection; the halfway point has no time so far, the Cairn's
picture, and the plain arrow on; Your areas has no count of areas ("four to six is a good place to
start") and no label over the suggestions; the levels have no line under each; the goals screen
quotes the nearest stepping stone but no longer the 5-year mark, which made it too busy; "Today" is
gone from the foot of Now to 5 years. The marks and stones are written in digits ("5", "10", "30").

## Note, 2026-12-14: the fourth round

From Noah's fourth set of notes; the look is in ADR-0030's note of the same day. The load check's
screen is now **Quick overview**, a glance: the table is the slide, with a faint header (Area,
Weight, Tasks, Goals), each area's level in words, its tasks' pips and then its goals' pips in their
own columns. Under it the totals as chips (Areas, Tasks, Goals) and one sentence: go on to the
report with the plain arrow, or back to adjust. The load check's notes, its question, "Let me
lighten it" and its trimming are gone from the screen; `logic/load.ts` still counts the plan. The
goal cards show their examples again, dimmed, from `content/interface/onboarding.txt`.

"Weight" as that column's header is the one place Waystone's words say "weight" (Noah, fourth
round); everywhere else an area has a level. `test/app/copy/no-weight.test.ts` holds the rule and
its one exception. The plan editor's two "weigh" lines were reworded with it.

