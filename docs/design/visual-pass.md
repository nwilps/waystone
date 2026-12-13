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

Revised 2026-12-13 from Noah's notes on the first build:

```
┌──────────────────────────────────────────┬──────────────┐
│ WAYSTONE (ASCII, full size: its own lane)│ Next meeting │
├──────────────┬───────────────────────────┼──────────────┤
│ Memory       │                           │ Q4 2026      │
├──────────────┤  Today                    │ Mon … Sun    │
│ Signals      │  (the biggest panel,      │ OCTOBER ──── │
├──────────────┤   main focus)             │ NOVEMBER ─── │
│ Tasks        │                           │ DECEMBER ─── │
└──────────────┴───────────────────────────┴──────────────┘
         [ Add task ]  [ Past ]  [ Settings ]   (pills, like Write-ist)
```

- The Waystone ASCII title's full height is a clear lane across the top, with no card and no welcome
  line. Nothing sits beside it but Next meeting, in the top-right corner. The title is at least the
  size it had before the visual pass (about 13.6px glyphs), up to 18px, fitted to the lane.
- The left and right columns are one width (`--width-dashboard-side`); Today takes what is left.
- Left column: Memory of the day (a small card), then Signals, then Tasks, each its own card. The
  day's Signals and its open tasks (by area) live there, not in Today.
- Today is the main focus and the largest panel: the day's goals by area.
- Calendar: one tall card on the right. The quarter's three months flow one into the next under one
  row of weekdays, each month's name a light divider. The arrows move a quarter.
- Add task, Past, and Settings become pills along the bottom, like Write-ist. The dev button stays dev-only.
- The backup-problem notice stays quiet, under the title.
- Every dashboard card is made by one helper, `app/src/ui/panel.ts`.
- The layout is fixed (no dragging or resizing panels).
- Flexible, and must look right at every size. Under 1400px wide the title takes the whole lane and
  Next meeting heads the right column, above the calendar. Under 1100px, two columns: Next meeting,
  memory, Signals, Tasks and the calendar on the left, Today on the right, and the dashboard scrolls.
  Under 760px, one scrolling column: title, Next meeting, Today, memory, Signals, Tasks, calendar.

## Meetings
- Each slide is one large panel centered on the screen.
- Some titles or extra details may live outside the panel (to be defined as we go).
- Back and Continue sit to the left and right of the panel, always visible no matter how far the panel scrolls.
- The left and right arrow keys do the same as Back and Continue (when not typing in a field).

## Motion
Gentle and quick. A soft slide and fade between meeting slides in the direction of travel, and cards ease in when the dashboard opens. Nothing bounces or makes you wait. "Reduce motion" turns it all off.

## Standing rules
Plain English, Lucide icons, design tokens, no toasts, quiet corrections. Copy never says "weight" or "weighs". Tests never hardcode words from content/. No new user-facing words in code; all words go in content/.
