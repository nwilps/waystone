# A report is written once, at the end of each meeting

*Decided 2026-12-08 with Noah.*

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
