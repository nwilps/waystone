# Meeting scripts and the question pool ship with the app

*Decided 2026-12-08 with Noah.*

*Added to by ADR-0021: a question can carry quiet tags that decide who is asked it.*

*Added to by ADR-0026: follow-up lines (`+ `) and drawn screens (`draw N`) in the question files.*

*Added to by ADR-0027: the interface's own words live in `content/interface/`, and the wording
editor (dev only) edits every content file.*

The meeting scripts and the question pool are part of the app, kept in this repository as simple
text files: one question per line, grouped by bucket, with internal labels never shown to users. An
author adds a question by adding a line; users get it in the next update. The database remembers
which questions the user has been drawn, so repeats stay rare.

**The repository is public, and that is accepted.** Anyone can read the pool, but the surprise comes
from random draws, and someone who reads the pool to spoil it isn't who Waystone is for.

**Not content.** Time-capsule questions the user writes to their future self are the user's own data.
They live only in the database, never in the repository.

**Rejected.** Fetching the pool from a private server (breaks local-first, needs internet).
Encrypting it in the repository (false security: the app must be able to unlock it).

## In the code

`content/meetings/` holds, for each meeting type, `-script.txt` (what Waystone says), `-questionnaire.txt`
(asked every time, ADR-0016) and `-pool.txt` (drawn at random). `app/src/logic/draw.ts` draws from
the pool, leaving out questions asked at the last few meetings of the same type; the draw is saved in
`question_draws` when the meeting starts.
