# A report is written once, at the end of each meeting

*Decided 2026-12-08 with Noah. Its layout, and a full record kept in every report for a later
import, are ADR-0032.*

At the end of each meeting Waystone writes one Markdown report into the folder the user chose. It is
a dated snapshot of how the user was doing that day, and the app never rewrites it. Once written it
belongs to the user, who may edit, highlight or annotate it (in an Obsidian vault, say).

**Safety copy.** Waystone keeps its own untouched copy of every report in its database. If the user
deletes a report or changes it beyond recognition, Waystone can write it out again from that copy,
so no report is ever lost.

**Why.** Each meeting lays a stone on the cairn. A report should be a true record of how the user
saw things on the day, not something that shifts when later data changes. Later corrections show up
in the next report.

**Rejected.** Live reports regenerated whenever data changes: always current, but they lose the
snapshot and would overwrite the user's own notes.

## In the code

- The report is built before its meeting is marked finished. Marking it finished and keeping
  Waystone's copy happen in one transaction (`store::finish_with_report`), so a meeting can't end
  without its report: if building or keeping it fails, the meeting stays open and the button works
  again. Only then is the file written; if that fails, the copy is kept, the stone-laid screen says
  why quietly, and the Past view can write it again.
- The report's tracked scores are the reveal's: both score the data as it stood when the reveal
  was first shown (ADR-0010), so a task carried forward or dropped later in the meeting counts the
  same way in both.
