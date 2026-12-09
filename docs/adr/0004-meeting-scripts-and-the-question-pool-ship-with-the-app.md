# Meeting scripts and the question pool ship with the app

*Decided 2026-12-08 with Noah.*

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
