# What a report contains

*Decided 2026-12-08 with Noah. Fills in ADR-0002.*

A report reads like a record of the meeting, top to bottom:

1. **Header:** the meeting type, date, the user's age and how long the meeting took.
2. **Scores:** felt beside tracked, overall, then by category, then by goal, with the gaps called
   out. The first yearly meeting has felt scores only.
3. **Reflection:** the user's answers, in their own words.
4. **Memories.**
5. **Changes, with their reasons** (ADR-0005).
6. **The plan going forward:** goals and targets, tasks carried forward, the quarter's focus, and the
   trajectory.

**Left out.** The raw daily check-ins stay in the app; the report only summarises them.

**Why.** A report should be something the user enjoys rereading years later, not rows of noise.

**Later idea (Noah).** Show the change since the previous meeting, GitHub-diff style ("+24" in green,
"−12" in red). Not needed for the first version. Plain Markdown has no colour, so this would need
HTML spans or symbols in Obsidian.

## In the code

Reports aren't built yet. What they will read is being recorded now: meeting answers, Memories,
felt scores with their notes, dated changes with reasons, and the trajectory.
