# Meeting polish: Waystone words' reminders, no scroll bars, scroll chevrons, and Edit words' flag and new words

*Asked for by Noah on 2026-12-16; built by an agent, for Noah to review. Changes ADR-0026 (the
Waystone words: a word made in Edit words is underlined everywhere; the pointer shows a question
mark), ADR-0027 (the wording editor is removed; Edit words writes the change list now) and ADR-0029
(Edit words gains a flag and new words).*

## A Waystone word's reminder

The reminder is a small card like a dropdown's list: the same paper, corners and shadow, in the
interface's sans-serif face and the quieter ink, so it never outweighs the words around it. The
pointer over the word is Lucide's pointer with its `question-mark` beside it, drawn in the theme's
ink (`ui/term.ts`; the system's help pointer is the fallback).

It lives on a layer of its own, out of every panel, so it can never make a panel scroll. It opens
below the word, or above it when there isn't room below, and moves sideways so it is never cut off.
The room is the part of the panel that shows and the window; when the panel is too small either way,
the window alone (`logic/tip-place.ts`, tested at every edge and corner). Scrolling or resizing
closes it; the pointer may move onto it without closing it.

**Where a Waystone word is underlined** (Noah, 2026-12-16, after finding "memory" and "year mark"
without their reminders): everywhere on a meeting's or the onboarding's card, not only in its script
lines: the heading, the questions, the follow-ups' and fields' labels, the chips, the report's
headings. Every time the word appears, not only the first time on a line, in any letter case,
singular or plural ("memories" too), and with its parts joined by a hyphen ("10-year mark",
`linkWords` in `logic/glossary.ts`). Never inside anything pressed, typed in, slid or picked (a
button, a field, a slider, a dropdown, a choice's card), and never in the user's own words where
they are shown (marked `data-own`; on the report's paper, everything but its headings). Waystone's
own words are still never underlined before the screen that teaches them, nor on it but where
`LINKED_WHERE_TAUGHT` says so.

## No scroll bars, and chevrons instead

No scroll bar is drawn anywhere (`app.css`); the wheel, a trackpad and the keys scroll as before. A
box that scrolls shows small chevrons, borrowed from Write-ist (`ui/scroll-chevrons.ts`,
`logic/scroll-chevrons.ts`): up while words have scrolled off its top, down while words wait under
its bottom, neither when everything fits. They are for the eye only, never in the pointer's way,
and kept right on the first draw, after every scroll, resize, change of content and font load.
Write-ist's lessons are kept: what is out of view is read off the content with a pixel's tolerance,
as the scroll counters are rounded at a fractional scale, and a chevron also goes when the box
cannot move that way. They nudge gently, and keep still under reduced motion.

They are on every meeting slide (the Meeting report slide is the one that scrolls today), every
dashboard card that scrolls, and every dialog, whose body now scrolls under its header. A dropdown's
list, a field of several lines and the report's wide tables scroll without them.

## Edit words: the flag, Waystone words' reminders, and new words

The wording editor is removed; Edit words is the way Noah changes words. Its bar has a flag: it
writes a `change` flag for the screen on show into `content/editor-changes.md` (a meeting's step as
`quarterly/question:2`, a dialog as `app/` and its heading, else `app/dashboard`), with what Claude
should change. Opened again, it holds the note to edit, and a way to clear the flag; emptied, the
flag goes. A flag written earlier with another action keeps it. The flag is filled in while the
screen on show has one.

A Waystone word's reminder can be clicked and changed like any other words, saved to its line in
`content/glossary.txt`. Words selected on the paper (dragged across) can be made a new Waystone word:
a small book by the selection opens a box for the word and its reminder, added as a new `[word]`
section at the end of `content/glossary.txt`, in its existing format.

A word made this way has no screen to teach it, so it is underlined everywhere from then on, the
onboarding included. Waystone's own words are listed in `logic/glossary.ts` (`TAUGHT_ON`, and
`TAUGHT_AFTER_ONBOARDING` for Signal); any other word in the glossary is one made in Edit words. The
file's format doesn't change. Words are underlined wherever Waystone's own are (above).
