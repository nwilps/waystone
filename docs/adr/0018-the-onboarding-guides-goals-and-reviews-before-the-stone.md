# The onboarding guides the goals, checks the load and reviews before the stone

*Decided 2026-12-09 with Noah. Changes ADR-0012's day two: its goals step, its suggestions, and its
end, where the reveal was. The review before the stone is replaced by ADR-0032's Meeting report:
the report as it will be written, with no Edit buttons.*

*Changed by ADR-0020: one goal an area is suggested, not one to three; an area can have none; the
load check encourages starting small, with lower thresholds.*

*Changed by ADR-0028's fourth-round note (2026-12-14): the load check's screen is Quick overview, a
table and its totals, with no notes, question or trimming on it.*

*Changed by ADR-0026: each area's goals are two pages with kind cards and a plain priority,
Signals leave the onboarding, the load check is a card, and the review's Edit buttons are plain.*

*Changed by ADR-0028: each area's goals are one screen with six goal cards; priority and Elevate
have their own optional screens after the focus.*

**Day one's prompts touch the areas of a life.** The guided writing still looks back by feeling,
memory and gratitude, and between its prompts it now touches the areas most lives have: health,
work, money, relationships and people, creativity and play, home, learning, and inner life. One
prompt is about gratitude. The prompts stay generic and stay drafts for Noah to replace.

**Area suggestions come in two kinds, nothing chosen for you.** The areas day one's writing
mentions are offered "from what you wrote", by the keyword matching ADR-0012 set out. Apart from
them, a short list of common areas is offered as optional ideas. A plain line says most people land
on four to seven. Two areas that overlap can be merged into one: the names are combined (and can be
changed), the higher level is kept, and the goals move across. Felt scores lock (ADR-0010), so the
area that carries on is the one whose felt score is kept; if both have one, the user picks. This is
setup, so no reason is asked for; the record still says it was merged.

**Goals are guided, one area at a time.** Each area starts with a short free-write ("What would
make 2027 a great year for Health?"), kept as an answer and so in the report. Then one to three
goals are pulled out of it; more can be added, with a quiet suggestion to keep it small. The style
is picked by a plain question, never by its name:

- "Something you do regularly?": frequency.
- "Something to do less of?": negative frequency.
- "A finish line you can measure?": qualitative, concrete.
- "Hard to measure, judged by feel?": qualitative, vague, or a 1–10 goal.
- "A one-off job?": a task.

The usual goal form takes the details, and says what scoring 100 means before the goal is saved:
"100 = Running 3 times a week, every week of the quarter." The page says where you are ("Area 2 of
5"); Back and Continue move between the areas. The Signals follow the last area.

**A load check, after the focus.** It looks at the whole plan, weighting each goal by its area's
level (Core more, Light less) and a one-off task as half a goal, and gently flags too much: "You've
set 14 goals across 6 areas. That's a lot for one quarter alongside real life. Want to trim any?" It
also notices one crowded area, or a Light area with more than a couple of goals. Goals can be
trimmed right there. It never blocks: "Keep them all" carries on.

**A review before the stone.** One page sums up everything: the name; the areas with their levels,
felt scores and the focus; the vision and the 10- and 5-year marks with the ages they fall at; the
stepping stones; the goals per area with their style and what 100 means; the Signals; the focus.
Each part has an Edit link that goes to its step, whose Continue becomes "Back to the review". The
review's last button is "Lay the first stone". The path, from the vision down to the year ahead, is
revealed as the stone is laid: it took the place of the separate reveal step.

**Why.** A bare "Add a goal" with a list of style names asked the user to know the scoring before
they had used it, and nothing showed the plan whole before it was settled. Overcommitting in the
first quarter is the likeliest way to fall off; a gentle word at the right moment is cheap.

**Not now.** Linking goals to stepping stones, a "why this area matters" line, and the meeting
changes found in the same review (takeaways, per-goal review).

## In the code

- `app/src/logic/guided-goals.ts`: the area prompt, the plain questions, the goal-count words, and
  `whatHundredMeans`, a pure function over a goal's settings (tested for every style).
- `app/src/logic/load.ts`: `loadCheck`, with every threshold in `LOAD`, to tune.
- `app/src/logic/merge.ts`: `planMerge`. `app/src/logic/suggestions.ts`: `COMMON_AREAS` and
  `areaCountWords`.
- `app/src/logic/onboarding.ts`: day two ends `goals, focus, load, review`. Each goals page shown is
  recorded as `goals:N`, so the onboarding reopens on that area; an onboarding left at the old
  `reveal` step reopens at the review.
- `app/src/screens/stepper.ts`: a page can move within itself (`advance`, `retreat`), send Continue
  somewhere else (`nextStep`), and leave for any step (`goTo`, the Edit links).
