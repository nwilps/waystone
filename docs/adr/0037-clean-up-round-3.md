# Clean-up round 3: forms under what they change, the goal cards in Settings, the birthday's boxes

*Asked for by Noah on 2026-12-17; built by an agent, for Noah to review. Changes ADR-0036 (Settings'
forms open right under what they change, with one-word buttons and a small cross; a goal is added
in Settings with the onboarding's goal cards; the birthday is typed in three boxes).*

## Settings

- **Forms under what they change.** Changing or retiring an area, a goal, a task or a Signal opens
  its form right under that row; adding from a section's plus opens it right under the heading.
  One is open at a time: opening another, the same button again, the form's small cross, Escape or
  a press anywhere else lets it go, and the dialog stays. The form is a raised card on the quiet
  one, each row its name on the left and its control on the right.
- **One word to keep it.** Save keeps a change or an addition; Retire stops an area, a goal or a
  Signal; Drop stops a task. Cancel is a small cross (Lucide's X), the meetings' forms' too.
- **The plus over the icons.** A section's plus (Areas, Goals, Signals) sits straight above the
  icons on the rows under it.
- **Adding an area** asks its name and its level, Important to start. No reason.
- **Adding a goal** uses the onboarding's six goal cards (`screens/goal-cards.ts`), so a goal is
  added the same way everywhere, with its area above them when there is more than one, Save and
  the cross under them. Save waits until a card is open. A goal starts at Medium priority, a
  one-off at Low as the dashboard adds it; both count from today, with no reason asked. Changing a
  goal stays in Settings' rows, with why, as ADR-0036 set it.
- **The birthday** is typed in the onboarding's three boxes, DD/MM/YYYY, with no calendar
  (`ui/date-boxes.ts`, shared). It is kept once it is a whole, real date; until then nothing is
  saved, and a whole date that can't be a birthday is said quietly.
- **The name field** is narrower: room for most names, and a long one scrolls inside.

## Dialogs

The close button at the top right of every dialog has no fill, at rest, on hover or with focus; it
only brightens.

## The dashboard

The top scroll chevron on Signals and Tasks sits as far from the card's top as Today's. Their words
keep their place: the chevron is given Today's room as the card's scroll padding, which
`ui/scroll-chevrons.ts` reads as the room a chevron sits in.
