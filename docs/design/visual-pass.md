# Waystone visual pass — spec (agreed with Noah, 2026-12-12)

## Feel
A clean modern app with the calm of a paper journal. No theme picker.
- Light mode: quiet paper. Warm off-white background, ink-dark text.
- Dark mode: cozy fireside. Warm charcoal (not cold blue-black).
- Trail-map character lives in the background and key moments, not the controls.

## Light and dark
Follow the system setting by default. Settings offers System / Light / Dark.

## Color
- One accent: muted moss green, used for primary buttons, highlights, focus, and progress along the path. Tuned for both modes.
- All colors are design tokens in one place. No raw colors in components.

## Fonts (a starting point, not final)
- Reading font: Literata. Used for meeting questions, headings, memories, answers, and the report.
- Interface font: Source Sans 3. Used for buttons, labels, menus, and dashboard chrome.
- Both bundled locally (offline). Exactly two font tokens (reading, interface) defined in one place, so swapping a font is a one-line change. No font names anywhere else.

## Panels
Floating cards with soft shadows, gently rounded corners, small even gaps between them.
In dark mode, cards sit a shade lighter than the charcoal background so they still read as raised (shadow alone barely shows).

## Background
A quiet topographic map behind the cards: contour lines, heavier index lines every few rings, maybe a whisper of elevation shading. Watermark-level, so the cards and text always win. Stronger trail touches only where they mean something: the path image, the cairn, and the report.

## Dashboard
Fills the screen with panels. Each part gets its own panel and scrolls inside itself when needed.

```
┌───────────────────┬────────────────────────┬──────────┐
│ WAYSTONE (ASCII)  │                        │ Month 1  │
│ Welcome line      │  Today                 │          │
├───────────────────┤                        ├──────────┤
│ Next meeting      │  (the biggest panel,   │ Month 2  │
│ start / skip      │   main focus)          │          │
├───────────────────┤                        ├──────────┤
│ Memory of the day │                        │ Month 3  │
└───────────────────┴────────────────────────┴──────────┘
         [ Add task ]  [ Past ]  [ Settings ]   (pills, like Write-ist)
```

- The Waystone ASCII title sits top left, with the welcome line under it (no panel of its own).
- Today is the main focus and the largest panel.
- Memory of the day is a smaller panel.
- Calendar: a tall, thin panel on the right showing all three months of the current (or next) quarter, stacked top to bottom.
- Add task, Past, and Settings become pills along the bottom, like Write-ist. The dev button stays dev-only.
- The backup-problem notice stays quiet (inside the relevant panel or under the title).
- The layout is fixed (no dragging or resizing panels).
- Flexible: on smaller windows the panels stack into one scrolling column. Must look right at every size.

## Meetings
- Each slide is one large panel centered on the screen.
- Some titles or extra details may live outside the panel (to be defined as we go).
- Back and Continue sit to the left and right of the panel, always visible no matter how far the panel scrolls.
- The left and right arrow keys do the same as Back and Continue (when not typing in a field).

## Motion
Gentle and quick. A soft slide and fade between meeting slides in the direction of travel, and cards ease in when the dashboard opens. Nothing bounces or makes you wait. "Reduce motion" turns it all off.

## Standing rules
Plain English, Lucide icons, design tokens, no toasts, quiet corrections. Copy never says "weight" or "weighs". Tests never hardcode words from content/. No new user-facing words in code; all words go in content/.
