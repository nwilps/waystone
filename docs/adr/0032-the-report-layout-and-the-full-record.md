# The report's layout, the Meeting report slide, and the full record

*Decided by Noah on 2026-12-14 and 2026-12-15 (the report redesign, settling the open question of
2026-12-14 on reports that hold all of a meeting's data). Built by an agent, for Noah to review.
Changes ADR-0013 (what a report contains and in what order) and ADR-0018 (the review before the
stone); relaxes ADR-0001, ADR-0002 and ADR-0014's rule that the app never reads a report back.*

## The layout

The master is a fictional sample report ("Sam", Q1 2027), kept outside the repository. The app
writes every report in its shape, a `---` line between every section:

1. **Header:** the stone's title; the meeting type, date, age and how long it took.
2. **Overall Score:** a small table, Felt, Tracked and Gap. Titled so it isn't confused with the
   area tables.
3. **The trajectory,** in time order: the 5-year mark, then the 10-year mark, then the 30-year
   vision, each a plain bold label with its words in italics and quotes on the next line. Each set
   of stepping stones sits under the mark it leads to (now to 5 years under the 5-year mark, 5 to 10
   years under the 10-year mark), as a quote block of italic bullets. **There are no area marks:**
   they were dropped from the design, and the report leaves out any still stored.
4. **Areas and goals:** one table per area, the area's row in bold and its goals beneath. Columns
   Felt, Tracked, Gap, Suggestions. **Gap is tracked minus felt,** signed: plus means it went
   better than it felt. An area's felt note follows its table in italics.
5. **Reflection:** each question bold and plain, its answer under it in a quote block, in italics
   and quotes. An answer of several paragraphs has each paragraph in italics, the quotes only at the
   very start and end.
6. **Memories:** under their years (ADR-0024), one quote block each.
7. **Changes,** split into "During the quarter" (or the year) and "In this meeting": a change
   recorded from the meeting's start on was made in it. Each is its own quote block: a bold title,
   "Goal Added - Feb. 10th:", then the name, with the area in brackets for goals and tasks. Details
   follow as bullets (Cadence, Level, To, Stage, and so on, old → new), then the reason as an italic
   quoted bullet; no reason, no bullet.
8. **The plan going forward,** as before.
9. **The full record** (below).

The first meeting (felt scores only) and yearly reports follow the same style.

## Suggestions

A Suggestions cell stays empty unless there is a real signal. The signals, at most two a row
(`MAX_SIGNALS`), and their thresholds are named constants in `app/src/logic/report-suggestions.ts`,
to tune after the dry run:

- **A gap of 10 points or more** (`GAP_GENTLE`), said more strongly from 20 (`GAP_STRONG`). Felt
  above tracked suggests a lower target (one fewer a week, for a frequency goal) or working on
  consistency; felt below tracked suggests raising or stretching the target.
- **Many days not logged** (`UNLOGGED_SHARE` of the goal's active days, at least
  `UNLOGGED_MIN_DAYS`): it says the days weren't logged, rather than that the goal fell short. Not
  for a goal rated weekly or monthly, whose other days are rightly empty.
- **Over target** (the real percentage above 100, ADR-0007), with any new target set in this
  meeting.
- **Stopped in the period.**
- **Consistency far from volume** (`MIX_GAP`, ADR-0007 and ADR-0008): bursts, or thin weeks.

Nothing says a small gap is "close to how it felt". When an area has one goal, the goal's row alone
carries the suggestion; an area with several goals says only its own gap.

## The meeting's last slide: Meeting report

The meeting's final slide, "Everything, on one paper" in the onboarding and the close in later
meetings, becomes **Meeting report.** It draws the report's Markdown as it will look, on one paper,
with **no Edit buttons**: to change something, the user goes back through the meeting. There is
then one thing to design, and what the user sees at the end is what they keep. **It shows
everything above the full record, never the record itself** (Noah, 2026-12-15): that lives only in
the saved file. In the onboarding the felt scores are still drafts until the stone is laid
(ADR-0023), so the slide shows them as they stand.

## The full record, for a later import

Each report ends with `## The full record` and a ```` ```text ```` block holding all the meeting's
data, still readable to a person: the profile (name, birth date, faith and tradition), the meeting's
period and its start and finish times, every area, goal, Signal, task and the whole-life trajectory
with their dated histories and reasons, the felt scores with their notes, the exact tracked scores,
the questions drawn, the memory nudges, and a daily log of the period (one line a goal, one
character a day; a yearly report, one block a quarter), with weekly ratings last. Check-ins logged
after the meeting aren't in it. The newest report alone can rebuild the current setup; all of them
together rebuild the history. The layout is fixed and documented in
[`docs/report-record.md`](../report-record.md). Its labels are a file format, not the interface's
words, so they live in the code, not in `content/`.

The birth date appears in the full record, and only there: above it, a report still shows only the
age.

**This relaxes "never read back".** ADR-0001, ADR-0002 and ADR-0014 said the app never reads a report
back. Reports are now written so that saved copies could one day be imported if something in the
app breaks. **No importer is built:** until one is, the app still reads nothing back, and edits
made to a report outside the app still don't matter. An importer, when it comes, needs its own
decision (what wins when a report and the database disagree, and what to do with a hand-edited
record).

**Why.** Very readable on top, with the dense data out of the way below. And a copy the user keeps
anywhere is also a backup of the meeting.

## In the code

- `app/src/logic/report.ts`: `buildReportParts` returns the body and the full record apart;
  `buildReport` joins them for the file. `describeChanges` returns structured changes.
- `app/src/logic/report-suggestions.ts`: the Gap and the Suggestions column.
- `app/src/logic/full-record.ts`: the full record.
- `app/src/logic/period-scores.ts`: each goal's consistency, volume, active and unlogged days.
- `app/src/logic/markdown.ts` and `app/src/ui/markdown.ts`: the report's Markdown read and drawn on
  the Meeting report slide.
- `app/src/screens/report-writer.ts`: `reportFor` gathers the data and returns the file's Markdown
  and the slide's `preview`.
