# The onboarding, redesigned after its dry run

*Decided 2026-12-10 by Noah, from his dry-run notes and the redesign brief. Changes ADR-0012 (two
fixed days; the profile screen; Memories; the number felt score), ADR-0018 (the goals step, the
Signals page, the load check's look, the review's Edit links), ADR-0020 ("No goal here yet"; the
area count) and ADR-0021 (the faith question's place and words). The felt score's lock is ADR-0023;
memories are ADR-0024; the trajectory and stones are ADR-0025.*

*Changed by ADR-0028: six goal cards on one screen an area, priority and Elevate on their own
optional screens, the halfway point and the second half merged, levels explained on the levels
screen, and the stones now to five years first.*

*Changed by ADR-0035: the Signals offer at the first check-in is gone; an empty Signals panel holds a
short note, and its plus opens a small field.*

*Changed by ADR-0033: a Waystone word made in Edit words is underlined everywhere, as no screen
teaches it; the reminder is a card placed inside the panel and window; the pointer over a word shows
Lucide's question mark.*

**Teach the Waystone words gradually.** Each word is taught on its own screen the first time it
comes up, and only after that is it underlined; hovering, focusing or tapping it shows a one-line
reminder from `content/glossary.txt` (a draft). No "?" icon and no caption.

**Two halves, not two fixed days.** "First half" looks back, "second half" looks forward. The
halfway screen offers a rest ("Carry on now" or "Stop here for now", of equal weight) and shows the
active time so far.

**The screens, in order.** Name and birth date (typed DD/MM/YYYY in three boxes, no picker; a date
that doesn't exist gets a quiet line); faith and spirituality on its own screen, in new words; the
cairn, explained; the opening (what a meeting is, what a reflection is, the two halves). The
reflections, each small and specific, one screen each with a field per follow-up, with memory
prompts between some. How the year felt, on the slider. The halfway point. The second half; what an
area is; the areas; how each area felt, one a screen; levels, explained; the levels as cards;
direction; the vision; toward ten years; the 10-year mark; toward five years; the 5-year mark;
stepping stones, explained; the two stages; goals, explained (what a goal is, what a score is, why
scores stay hidden until the meeting); the goals, area by area; the optional focus; the load check;
the review.

**Follow-ups in the content files.** A line starting `+ ` under a question is a follow-up on the
same screen, saved as its own answer under the same bucket; the report keeps it with its question.
Every question in several parts is split this way. A bucket ending `draw 4` is one screen whose
fields are drawn four from its follow-ups and saved per meeting: the inner-life reflection draws
four of eight. Hard-moment questions are few, usually optional follow-ups, and never a meeting's
first: the body reflection has an optional, care-framed "Was there a day your body needed more care
than it got?"; the home reflection an optional "somewhere other than your home".

**Areas.** Suggested up front, all of them: Health, Career, Finances, Relationships, Housekeeping,
Hobbies, Creativity, Learning, Faith, Spirituality, Side Projects. Faith and Spirituality are left
out for "Leave it out". Four to six is a good start; a quiet line says areas can be split or
combined; "Combine two areas" does it.

**Goals.** Each area has two pages. Picture it: one small field. Then pick one goal, with the
area's 5-year line and the nearest stepping stone quoted: the kind as cards with a Lucide icon, a
short name and a real example (Regular habit, "Run 3 times a week"; Do less of, "No more than 2
takeout meals a week"; Finish line, "Write 50,000 words"; Judged by feel, "Feel calmer at work,
rated daily"), and "Just watch it for now" as a card of equal weight. Priority is a plain question
("Within Health, how much does this one count? A little, Some, A lot"). Elevated isn't asked here;
it is there at meetings and in Settings.

**Signals and one-off tasks leave the onboarding.** Signals are offered at the first check-in:
explained, with Energy, Mood and Sleep suggested and room for one's own, or "Not now". One-off
tasks are added from the dashboard's Add task.

**The focus** is optional, with "No focus this quarter" chosen until another is. **The load check**
is a card: each area with its level as a stone and its goals as dots, watched areas marked, the
total at the foot, and one question under it, "Does this feel like a fair amount to carry through
the next three months?", with "Yes, this feels right" or "Let me lighten it", behind which the notes
and trimming wait. **The review** has plain Edit buttons whose accessible names say what they
edit, and Areas and Levels as separate sections.

**Active time.** How long a meeting took is the sum of the gaps between steps reached, each capped
at 20 minutes, shown rounded ("about 2½ hours") at the halfway point and when the stone is laid.
Nothing new is stored.

**Why.** The dry run found the old onboarding assumed its own language, crowded its screens, forced
two days and pressed for a locked number. The tone throughout is calm and unhurried, and the
structure comes first: the visual pass waits for a style session.

**An old run carries on.** Steps are recorded by name (ADR-0014); a step renamed here carries on at
its new place (`send-off` at `halfway`, `day-two` at `second-half`, `memories` at `felt`,
`stepping-stones` at `stones-far`).

## In the code

- `app/src/logic/onboarding.ts`: the steps, the halves, paging and resume. `app/src/logic/glossary.ts`
  and `app/src/ui/term.ts`: the words. `app/src/logic/birth-date.ts`, `time.ts`, `suggestions.ts`,
  `guided-goals.ts` (`GOAL_KINDS`, `priorityQuestion`). `app/src/logic/content.ts`: follow-ups and
  drawn screens.
- `app/src/screens/onboarding.ts`, `paged.ts`, `shared-steps.ts`; the Signals offer in
  `check-in.ts` (local setting `signals_offered`, command `set_signals_offered`).
- `content/onboarding/`, `content/glossary.txt`, `content/memory-nudges.txt`: drafts.
