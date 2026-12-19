# Memories: gathered through every meeting, kept with their year, one a day on the dashboard

*Decided 2026-12-10 by Noah, from the onboarding's dry run. Changes ADR-0012's Memories step (one
line per moment, in a list) and adds to ADR-0015's dashboard and Past view.*

*Changed by ADR-0038: Settings ▸ Memories changes any memory, a meeting's after it is over too,
keeps one out of the memory of the day, or retires it.*

**Memory prompts, not a list.** Every meeting, the onboarding included, has at least three memory
prompts at random spots between its questions or reflections, sometimes a few more by chance
(never before the first). Where they fall, and the kind of memory each nudges toward ("Perhaps a
small one.", "Perhaps one that made you laugh."), are drawn when the meeting starts and saved, the
way the question draw is (ADR-0004), so a break never moves them. The onboarding draws them once
the faith question is answered, since that decides its reflections. Each prompt is one sentence,
"Describe one memory from {year} in a single sentence.", at most 240 characters, with a quiet count
near the end; each can be skipped. The nudges are in `content/memory-nudges.txt`, a draft.

**Every memory has a year.** A meeting's memories take the year it reviews; one added from the
dashboard takes this year, and the year can be changed. The year is shown with the memory wherever
it appears.

**Memories without a meeting.** "Add a memory" on the dashboard adds one at any time. Such a
memory stays editable; a meeting's memories are fixed once the meeting is over, as before.

**The pool.** Past has a Memories section: every memory, newest first, with its year and where it
came from ("From the first meeting", "Added on the dashboard").

**One a day on the dashboard.** The dashboard shows one memory a day, chosen by the date so it
stays the same all day, with a quiet arrow for another. Any memory can be marked "Not on the
dashboard", at its prompt, on the dashboard or in the pool, so a hard one is kept without appearing
uninvited. *(Changed by Noah, 2026-12-13, see ADR-0015: the memory of the day is fixed for the day,
with no arrow for another and no hide button on the dashboard; "Not on the dashboard" stays at the
prompt, when adding one, and in the pool. A memory is added with the panel's plus.)* That mark can be changed any time, even once the meeting is over.

**Why.** A list at the end of day one was easy to skip and gave no sense of how many or how long.
Prompts spread through a meeting gather memories of every kind; a pool and a daily memory turn the
record into something lived with.

## In the code

- Migration 0006 rebuilds `memories` (SQLite can't otherwise let the meeting be empty): an optional
  meeting, the prompt it answered (`spot_id`, one memory per prompt), `year` and `on_dashboard`.
  Existing memories keep their IDs and take their meeting's year. New `memory_spots` holds each
  meeting's drawn prompts, append-only. A 240-character rule applies to new and edited memories.
- Commands: `list_all_memories`, `add_memory` (an input with an optional meeting, prompt and
  year), `edit_memory` (with an optional year), `set_memory_on_dashboard`, `list_memory_spots`,
  `save_memory_spots`.
- `app/src/logic/memories.ts`: the draw, the memory of the day, the sentence's limit.
  `app/src/screens/shared-steps.ts`: `memoryStep`. `app/src/screens/memories.ts`: the dashboard card,
  Add a memory, the pool.

## Note, 2026-12-14: every memory on the dashboard, and no skip

Decided by Noah. "Not on the dashboard" is gone, from the memory prompts, Add a memory and the
pool: every memory can be the memory of the day. A memory kept off it before then is shown too; its
`on_dashboard` stays in the database and is no longer read. A memory prompt has no Skip this one:
going on with nothing written passes it by, and nothing empty is kept. Its count is always shown,
dim in the field's corner, as what is written against the limit. At the onboarding the prompt is the
script's one line, with no title and no nudge; a meeting's keeps both.
