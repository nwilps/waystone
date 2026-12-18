# Categories, goals and tracking styles change with a date, and history is kept

*Decided 2026-12-08 with Noah.*

*Changed by ADR-0036: outside a meeting a change takes effect today, with no day to pick; a change
to an area or a goal, and retiring one, needs a reason; a Signal is renamed or retired with none.*

Categories, goals and a goal's tracking style can change at any time. Every change is dated and the
old version is kept. The app asks for a reason: required during a meeting, optional outside one. The
next report lists every change since the last meeting ("Reading goal changed Feb 12 from 20 to 15
min: new job"). Nothing is deleted: a dropped goal or category is retired with a date and a reason,
and stays in the history.

**Scoring follows history.** A period's tracked score measures each day against the goal as it was
that day. If a goal switches style mid-quarter, the quarter is scored in two stretches: the old style
before the switch, the new one after.

**Tracking styles are the authors'.** Users choose from the styles Waystone offers; they cannot
write their own scoring rules. New styles arrive in updates. Each style is self-contained code that
defines what the user logs each day, how a period's entries become a 0–100 tracked score, and how it
appears in reports, so adding one touches nothing else and old data keeps working. The first version
ships four (frequency, negative frequency, qualitative, 1–10), and tasks (ADR-0011).

**Why.** The meeting stays the normal place for change, but nobody is forced to wait for one.
Changes between meetings are allowed but honest: they never quietly rewrite the past.

**Rejected.** Locking changes between meetings (too rigid). Fully open edits with no history
(breaks scoring and the record).

## In the code

Each category, goal, signal and task has an identity row and append-only dated versions. The
version in effect on a day is the latest `effective_on` on or before it, ties broken by
`recorded_at`, then ID. Retiring is itself a version and needs a reason. In the engine, a stretch is
a run of days under the same style and settings (`src/scoring/history.ts`); stretches are averaged,
weighted by their known days.
