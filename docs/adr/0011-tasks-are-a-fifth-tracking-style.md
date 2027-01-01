# Tasks: a fifth tracking style for one-off work

*Decided 2026-12-08 with Noah.*

*Changed by ADR-0038: a task can belong to the Tasks area, Waystone's own, scored like a Light area
from its tasks alone, with no felt score.*

*Added to by ADR-0039: no task is filed in a quarter before the first meeting's plan begins.*

A task is plain one-off work, done or not (file taxes, book the trip, finish the draft). The due date
is optional; without one, the deadline is the end of the quarter. Each task has a High, Medium or Low
priority.

**The late ladder.** Done on time = 100; up to 3 days late = 75; up to a week late = 50; later in the
quarter = 25; not done = 0.

**Where tasks live.** Every task belongs to a real category; there is no "Tasks" category. Within a
category, the quarter's tasks pool into one line ("Finances tasks"): the priority-weighted average
of their scores. That line counts as one goal in its category, Medium priority by default and
adjustable, so a pile of small errands can't outweigh the category's habits.

**Adding.** Tasks can be added any time. Tasks set at a meeting are the plan; later ones are marked
with their date in the report ("added Feb 3").

**At the meeting** each unfinished task is carried forward or dropped, with a reason (ADR-0005).

**Later idea.** Stepping stones are big one-off tasks on a longer clock; a quarterly meeting could
break one into that quarter's tasks.

**Why.** Much real progress is one-off. Counting each task as a full goal would reward stuffing
categories with easy errands, the backwards incentive ADR-0006 rejects. The ladder keeps a deadline
meaningful while still making a late finish worth doing.
