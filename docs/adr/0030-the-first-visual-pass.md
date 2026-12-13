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
- **The dashboard** fills the window: the title and welcome top left with no card, Next meeting and
  the memory of the day below them, Today largest in the middle, the current quarter's three months
  stacked in a thin column on the right (the arrows move a quarter), and Add task, Past and Settings
  as pills along the bottom. Each card scrolls inside itself; smaller windows stack the cards.
- **A meeting's slide** is one large card in the middle, with Back and Continue beside it, outside
  the card. The left and right arrows do the same, except while typing in a field or on the felt
  slider, and never with a modifier held (Ctrl+Shift+E stays Edit words', ADR-0029).
- **Motion** is gentle and quick: a soft slide and fade between slides in the direction of travel,
  cards easing in when the dashboard opens. Reduce motion turns it all off.

**Not yet:** the Areas screen, the path image, the report's look, and meeting details outside the
card.
