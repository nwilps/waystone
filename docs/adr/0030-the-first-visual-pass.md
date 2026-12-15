# The first visual pass: quiet paper and fireside, cards, and slides

*Agreed with Noah on 2026-12-12; built by an agent, for Noah to review. The spec, word for word, is
[`docs/design/visual-pass.md`](../design/visual-pass.md). Changes ADR-0015's layout (the dashboard as
cards, the tools as pills, the calendar as a quarter) and adds keys to the meeting frame.*

**Why.** Waystone so far wore Write-ist's dark palette as a stand-in. This gives it its own look: a
clean modern app with the calm of a paper journal.

## What was decided

- **Light and dark.** Light is quiet paper (warm off-white, ink-dark text); dark is a cozy fireside
  (warm charcoal). Waystone follows the system's setting; Settings offers System, Light and Dark.
  The choice is a local setting (`appearance`), like the report folder: it stays on the device.
- **One accent,** a muted moss green, tuned for each theme. Every colour is a token in
  `app/src/style/tokens.css`; no component holds one.
- **Two faces,** bundled for offline use under the SIL Open Font License: Literata for reading
  (questions, headings, memories, answers) and Source Sans 3 for the interface. Exactly two tokens,
  `--face-reading` and `--face-interface`; the faces are named nowhere else. The ASCII title alone
  uses the system's generic monospace, since its art needs every glyph one width.
- **Cards** with soft shadows and gently rounded corners, small even gaps; in dark, a shade lighter
  than the background.
- **A topographic map** behind the cards at watermark strength (`app/src/style/topo.svg`, drawn as a
  mask in a token colour, so it follows the theme).
- **The dashboard** fills the window (revised with Noah on 2026-12-13; its columns revised again the
  same day, see ADR-0015's "The dashboard's columns", which replaces the placement below): the ASCII title at full size
  in a lane of its own across the top, with no card and no welcome line, and Next meeting in the
  lane's top-right corner; the memory of the day, Signals and Tasks as cards down the left, Today
  largest in the middle, and the current quarter as one tall card on the right, its months flowing
  into each other under light dividers (the arrows move a quarter). The two side columns share one
  width. Add task, Past and Settings are pills along the bottom. Each card scrolls inside itself;
  smaller windows stack the cards.
- **A meeting's slide** is one large card in the middle, with Back and Continue beside it, outside
  the card. The left and right arrows do the same, except while typing in a field or on the felt
  slider, and never with a modifier held (Ctrl+Shift+E stays Edit words', ADR-0029).
- **Motion** is gentle and quick: a soft slide and fade between slides in the direction of travel,
  cards easing in when the dashboard opens. Reduce motion turns it all off.

**Not yet:** the Areas screen, the path image, the report's look, and meeting details outside the
card.

## Note, 2026-12-14: fields, arrows and Enter

From Noah's notes on the onboarding (ADR-0028's note of the same day). A field being typed in has no
focus ring and no change of border: the cursor is enough. Buttons, sliders and choices keep theirs.
No field of several lines has a corner to drag; each starts about three lines tall, grows with its
words up to ten, then scrolls inside (`ui/writing.ts`, every one made there). Back and Continue are
arrows alone, Continue in the accent; Leave for now is an icon in the screen's top left corner.
Enter in a one-line field goes on to the next empty field, or Continues.

Later the same day, from Noah again. A chosen choice (the faith question, each area's level, the
quarter's focus: every `choices` in `ui/inputs.ts`) is no longer a solid accent fill but a faint wash
of the accent with an accent border, the text in its usual colour; the rows are compact and only as
wide as the widest, not the full width. The Cairn's screen has its own picture, drawn from a
photograph Noah sent: ten irregular stones hand-balanced on a boulder, wide and narrow by turns, a
pointed pebble on top, a few slabs with their grain, outlined in the marks' pictures' line and filled
in earthy tokens for light and dark (`cairnScene` in `ui/cairn.ts`). The cairn of laid stones in the
meetings is unchanged.

## Note, 2026-12-14: the third round (fills, not rings; drawn by hand; Waystone's own dropdowns)

From Noah's third set of notes on the onboarding; the shared pieces change every meeting too.

- **Hover and focus are a soft fill, never a border or ring.** Every button, chip, choice, card and
  dropdown takes the same soft tint on hover (`--colour-hover-fill`, the picked choice's wash), and
  keyboard focus shows the same tint (`:focus-visible` in `app.css`), so it stays visible. A picked
  choice keeps its accent border: that is the choice, not the hover. Continue is a darker, muted
  green at rest (`--colour-next-rest`) and the full green on hover or focus. It is an arrow alone,
  the opening's and the halfway point's included.
- **No small line above a step's heading** (no "First half: looking back", in the onboarding or the
  yearly and quarterly meetings). Its keys are gone, so ADR-0027's note on emptying them no longer
  applies.
- **Drawn by hand** (`ui/sketch.ts`): the Cairn's picture and the three marks' pictures are line
  drawings in one ink (`--colour-ink`), heavy and a little unsteady, with no colour or fill. The
  Cairn is nine flat, rough-edged slabs on a wide flat boulder, each slab a little off the one below,
  and it is shown at the halfway point too (replacing the small icon cairn and the time so far).
  This replaces the coloured cairn of the note above. The marks' pictures span the card: the far
  horizon, gently curved, with a large sun; real mountains, each slope its own; rolling hills with
  a near one to climb. Each has a winding path. Stepping stones show three Lucide ellipses at the
  card's foot.
- **Dropdowns are Waystone's own** (`ui/dropdown.ts`): a button with a Lucide chevron and a styled
  list, with the `<select>` hidden underneath holding the value. Arrows, Home, End, a letter,
  Enter, Space, Escape and Tab work. The dev tools keep the system's.
- **Layouts:** the tradition question opens beside the faith choices, so the card doesn't change
  height. A reflection's "n of 13" is at the card's foot. A memory's field is as wide as the card,
  with its count dim and clear of the corner. Added areas are chips with their cross inside. Each
  area's level card floats with a soft shadow, with its three levels in one row and its felt score as
  a plain number. Order what matters stacks High, Medium and Low, each as wide as the card. Elevate
  puts the goals three to a row. The goal cards are a little taller.
