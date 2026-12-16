# What a report contains

*Decided 2026-12-08 with Noah. Fills in ADR-0002. Changed by ADR-0032: the master layout, Gap and
Suggestions, changes split by when they were made, and a full record at the end, raw daily data
included, so "Left out" below no longer holds.*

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

`app/src/logic/report.ts` builds the Markdown from plain data (`buildReport`) and lists the changes
since the last meeting in words (`describeChanges`); `app/src/screens/report-writer.ts` gathers the
data. The header shows the age from `ageOn`, never the birthday. The shell keeps the copy in
`reports` and writes the file through `src-tauri/src/reports.rs`: a temporary file renamed into
place, beside (never over) a file of the same name.
