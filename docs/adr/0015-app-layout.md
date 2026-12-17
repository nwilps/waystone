# App layout: the dashboard is home, meetings get their own screen

*Decided 2026-12-08 with Noah.*

*Added to by ADR-0017: a fresh install opens on the dashboard, empty until the first meeting.*

*Added to by ADR-0024: a memory of the day on the dashboard, and a Memories pool in Past.*

*Changed by ADR-0035: Settings lists its sections down the left; Past is greyed out for now.*

*Changed by ADR-0030: the dashboard as cards filling the window, the tools as pills, and the calendar
as the quarter's three months.*

*Revised in place by Noah, 2026-12-13: the dashboard's columns, the panels' plus buttons, the Signals
gauge and the way dates are written (below). Followed up the same day (round 3 follow-up): the title,
the pills, tasks done by pressing their words, and the cards reaching the bottom. Follow-ups 2 and 3
the same day: the title's room, and a calendar that fits its card. Then layout scaling: the same
dashboard at every window size.*

**The dashboard is the home screen:** today's check-in, goals by category with this week's plain
counts only (ADR-0010), Signals to rate, and a countdown to the next meeting. Fast and plain on
purpose.

**A check-in calendar on the dashboard (Noah).** It shows at a glance which days are fully logged,
partly logged or empty. Clicking a day opens that day's check-in in a dialog; completing it fills the
day in. It shows completeness only, never scores, and is also how missing days are backfilled
(ADR-0007).

**Meetings get their own focused screen,** where the dungeon-master pacing happens (ADR-0010).

**Dialogs for secondary things:** Settings, the Past view (earlier quarters, their scores and
reports), adding a task, and others as they come up.

**The dashboard's columns (Noah, 2026-12-13).** At 1100px wide and more, four columns under the
title's lane, which has nothing beside it:

- **Left:** Next meeting (as tall as it needs), the memory of the day (a short card), and Signals,
  taking the height left over. Next meeting heads this column at every width.
- **Today**, the check-in, takes the rest of the width.
- **Tasks**, a full-height column of its own between Today and the calendar.
- **The calendar**, a full-height column: as narrow as a week of day cells, with as much card on
  either side of them as the card has above them.

The left column, Tasks and the calendar share that one width (`--width-dashboard-side`). Narrower
windows stack the cards as before.

**A plus to add (Noah, 2026-12-13).** The memory, Signals and Tasks panels each have a small plus,
icon only, in the title's top-right corner: it adds a memory, a Signal or a task in a dialog. It
replaces the Add task pill and the memory card's add button. The memory of the day has no buttons:
it is fixed for the day, with no skipping and no hiding from the dashboard (that is done in Past).

**Signals on a gauge (Noah, 2026-12-13).** Each Signal is one line: its name, an LED gauge of ten
bars (red, yellow, green from the left; lit up to the rating, the rest dim in their own colour) and
the number, or a dash before it is rated today. Click or drag across the bars, or use the arrow
keys. The gauge (`app/src/ui/led-gauge.ts`) is made to be reused, for meetings' sliders later.

**Dates (Noah, 2026-12-13).** Written in full as "Sunday, December 13th 2026", the year a shade
dimmer where the date stands alone (Today's heading), and as "December 24th" without the year (the
countdown, due dates). One helper writes them: `app/src/logic/dates-format.ts`.

**Round 3 follow-up (Noah, 2026-12-13).**

- **One width, seen as one.** The narrow cards (Next meeting, the memory, Signals, Tasks, the
  calendar) scroll without a scrollbar, as the calendar already did: a scrollbar inside one took its
  right-hand side, so it looked narrower than the rest.
- **The title** is one fixed size (`--size-title-art`, 12px), smaller only where its lane is too
  narrow. Its box is trimmed to its ink (`app/src/logic/title-ink.ts`), so the space above the art
  is the page's margin, the same as the space below it. (More room in follow-up 2.)
- **Past and Settings** are icons only (their words are the tooltip and the label), at the top
  right of the title's lane, over the calendar. Under 1100px wide they have a row of their own
  above the title. (Back at the bottom right in follow-up 2.)
- **The cards reach the window's bottom margin,** now that nothing sits under them.
- **Signals' gauge** sits straight on the card, with no well, and its lit bars glow faintly.
- **A task is its words:** pressing them marks it done, struck through and dimmed, and moves it under
  Completed at the bottom of Tasks; pressing again opens it. No checkbox.

**Round 3 follow-up 2 (Noah, 2026-12-13).**

- **Past and Settings** (and Dev, in dev mode) are back at the bottom right, icons only, on a row
  of their own under the cards, at every width; the cards end above it.
- **The title** keeps its 12px, with room to breathe: 40px of space seen above its ink, as round 3
  had, and the same below it (`--space-title-art`, the page margin included). (32px in follow-up 3.)
- **The narrow columns** are a tenth wider, 286px (`--width-dashboard-side`); Today gives up the
  room. The calendar's week fills the card's width, its days growing to fit, with as much card on
  either side as above.
- **The calendar never ends in an empty band.** Its days were a fixed size, so a column taller than
  the quarter left the rest blank under it. Height to spare is now shared out evenly between every
  two weeks and above every month's name; where there is none, the card scrolls.

**Round 3 follow-up 3 (Noah, 2026-12-13).** Noah's laptop shows 1200x675 (1920x1080 at 1.6), about
1180x650 for the window once its gaps are taken off: a size to design for.

- **The title** has 32px seen above its ink and below it (`--space-title-art`), the page's margin.
- **The calendar doesn't scroll.** Its days are as large as the card's width allows, or as its
  height allows for the whole quarter (the weekdays, every month's name and week, and the gaps),
  whichever is smaller. The gaps, the month names and the words shrink with the days; the words
  never under 10px. Where the height is the limit, the week is centred in the card, with as much
  card on its left as on its right. Height to spare is still shared out evenly. Only under a 20px
  day (`--size-calendar-day-min`) does the card scroll; at 1180 wide that is under about 720px
  tall for a quarter of sixteen weeks, so it still scrolls at 1180x650. Where the whole dashboard
  scrolls, the height sets no limit.

**Layout scaling (Noah, 2026-12-13).** The dashboard as it looks in Noah's 1200x675 window (1920x1080
at 1.6) is the design, and every window shows that same dashboard, larger or smaller.

- **The reference is 1650x928 CSS pixels.** Noah's window is 1200x675 logical pixels, but the page
  inside it is larger: Omarchy sets GTK's `text-scaling-factor` to 0.7273 (with `GDK_SCALE=2`),
  and WebKitGTK applies that as a page zoom of about 0.727, so the webview's CSS viewport is about
  1200/0.7273 x 675/0.7273 = 1650x928. That is the layout Noah likes (the narrow columns 286 CSS
  px, Today about 520); the sizes in follow-up 3 above are his window's logical pixels. At display
  scale 1 the same quirk makes his page about 2640x1485.
- **One unit.** Every length token is a number of `--unit`s (`tokens.css`), and a unit is one pixel
  at the reference size: `min(100vw / 1650, 100vh / 928)`, so the window's tighter side sets the
  scale. At 1650x928 it is exactly 1px, and nothing there changed. A window wider than the
  reference's shape gives its extra width to Today; a taller one gives its extra height to the
  cards that grow, and the calendar shares it out as before. The calendar's 20px smallest day is 20
  units, so it scrolls at the reference's shape as it did at the reference (see follow-up 3). The
  dashboard has no maximum width: a large window fills, it is never centred with empty sides.
- **Clamps.** Never under 0.7 (`--scale-min`), where the body's words are 10.5px, so a 1200x675 page
  with no zoom is the same dashboard at about 0.727; never over 4 (`--scale-max`, a window over
  6600x3712). The calendar's words are never under 10px.
- **Breakpoints,** each where the scaled dashboard stops fitting: the reference size times 0.7.
  Under 650px tall, the four columns keep their places and the dashboard scrolls. Under 1155px
  wide, two columns; under 532px (760 units at 0.7), one. Today is roomy (the old 1400px rule)
  only where the dashboard is over 1400 units wide; the reference is 1650, so that is every
  four-column window.
- **The text's size (Noah, 2026-12-13).** The first scaling left every word about 0.727 the size it
  had on Noah's laptop, the cards the right size. WebKitGTK zooms a `font-size` holding viewport or
  container units (`vw`, `cqw`) by its page zoom a second time, and each use of the unit worked out
  `100vw` again inside the font-size. The unit is now a registered length (`@property`, in
  `tokens.css`), resolved once on `:root`, so a font-size gets plain pixels and the words at
  1650x928 are what they were before scaling. The title's narrow-lane size and the calendar's words,
  sized from their containers, had the same fault (on main too, hidden by WebKit's smallest font
  size at the reference): they are registered lengths as well, declared inside their containers. A
  font-size never holds those units itself (`test/app/layout-scale.test.ts`). Registered lengths
  were then dropped: see the next point.
- **Sizes as plain pixels (Noah, 2026-12-16).** The released AppImage, built on Ubuntu 24.04 with
  WebKitGTK 2.52, drew everything, cards and words alike, 0.727 the size on Noah's laptop; Arch's
  WebKitGTK 2.54 did not. WebKitGTK 2.52 zooms a length registered with `@property` by the page
  zoom a second time (WebKit bug 314485, fixed in later WebKit), so the fix above became the fault.
  Now nothing is registered and no font-size holds `vw`, `vh` or `cq` units, not even through a
  custom property: `app/src/ui/sizes.ts` measures the window (`innerWidth`, `innerHeight`, what
  `100vw` and `100vh` are) and the title's and the calendar's containers (their content box, what
  `100cqw` and `100cqh` are) and sets them as pixels: `--window-width`, `--window-height`,
  `--title-width`, `--calendar-width` and `--calendar-height`. The formulas are the same and stay in
  the stylesheets; only where the sizes come from changed, so the layout is the same in every
  WebKit and in Chrome. `test/app/layout-scale.test.ts` follows every font-size through its custom
  properties and fails on a viewport or container unit, or on a registered length.

**Branding.** Noah will make an ASCII "WAYSTONE" title, as in Write-ist, and it should sit well in
the layout.

**Why.** The daily screen stays quick; the drama is saved for meetings.

## In the code

`app/src/screens/dashboard.ts`. The pure parts are in `app/src/logic/`: the week's counts
(`week-counts.ts`), the calendar's day states (`calendar.ts`), the countdown (`countdown.ts`), the
dates (`dates-format.ts`) and the gauge's arithmetic (`led-gauge.ts`). The grid is tokens in
`app/src/style/tokens.css`; the panels and their plus are `app/src/ui/panel.ts`.
The title's place is marked in `app/src/ui/title.ts`.
