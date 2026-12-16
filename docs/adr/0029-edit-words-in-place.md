# Edit words in place, and the wording editor's list as its fallback

*Asked for by Noah on 2026-12-12; built by an agent, for Noah to review. Adds to ADR-0027 (a second
way into the same saving, and an upgraded list) and to ADR-0022 (a fourth dev tool, removed with the
others).*

*Added to by ADR-0033: the wording editor's list is removed; Edit words' bar has a flag for the
screen on show, a Waystone word's reminder can be changed, and selected words made a new one.*

*Since ADR-0030, Back and Continue have keys too: the bare left and right arrows. Ctrl+Shift+E is
still free.*

**Why.** The wording editor shows every word one screen at a time, beside a preview. That is the way
to read through everything, but not the quickest way to fix one word seen while walking a meeting.
Edit words lets Noah use the app as usual and change any words where they stand.

## Turning it on

Only in dev mode (`npm run app:dev`): Dev, then Edit words, Turn on. A bar at the bottom right says
it is on and has Turn off. It stays on for the session, through a reload.

The Dev menu can't be reached inside a meeting, so **Ctrl+Shift+E** turns Edit words on and off from
anywhere: a meeting, a dialog, a box being typed in. Inside a meeting the step is saved and drawn
again where it stands; elsewhere the dashboard is. No screen uses the combination (the felt slider
takes the arrows, Page Up and Down, Home and End; Escape closes things; Back and Continue have no
keys). The bar's Turn off and the Dev menu name it. Like the rest, a build for real use doesn't
contain it (`release.test.ts`). Asked for by Noah on 2026-12-12.

## How it works

- **Hover** outlines the words under the pointer. **Click** opens a small editor beside them with
  the line exactly as written in its file, `{placeholders}` and all, and where it shows up in plain
  English. The paper shows the new words as they are typed, blanks filled as they were. **Save**
  (or Enter) writes that one line; **Cancel** (or Escape) puts the words back.
- **Hold Alt** to click through to the app. A field with something typed in it is always the app's;
  an empty one's hint can be clicked and changed.
- Saving is ADR-0027's: the line is checked with the real parsers, small slips are put right
  quietly, a real problem is said with the line and what to do, and the shell refuses to write over
  a file that changed on disk. Only that line changes.
- When several lines make up one stretch of words, the editor asks which one.

**Tracing words to lines.** While it is on, every line of words is read with invisible marks around
it (zero-width characters, `app/src/dev/marks.ts`). As the paper draws, the marks are taken off and
remembered against the element that shows them, its text or one of its attributes. Marks never
reach the shell: the client takes them off everything it sends.

Some lines are never marked, and are found by their words instead: the questions and the memory
nudges (saved answers are found again by their exact words), and the few interface lines saved with
the data as they are written (a removal's reason, a combined area's name, the area-goals prompt) or
read as a list (the number words). Words read once when the app loaded are found by their words too.

**Changes show at once.** The dev server no longer loads the paper again when a content file
changes: `content-files.ts` takes the new words in place, so a meeting stays where it was.

## What can't be clicked

Words read aloud and never shown, the report file's name, words saved as data, and words only seen
for a moment are reached from the wording editor's list. Its upgrades:

- Every line says where it shows up, in plain English ("Levels screen, button"), read from how the
  app's own code uses its key (`app/src/dev/locations.ts`), falling back on what the key's name says.
- A search finds any line in any file, by its words, its key or its place.
- Putting the cursor in a line outlines its words in the preview: the preview is read with the same
  marks.
- What is rarely needed waits under **Advanced**: the words you can't click, whole files, mockup
  cards, and the list of what isn't editable.

## Never in a build for real use

Two locks. In a build for real use `import.meta.env.DEV` is false: the Dev button is never drawn,
and Edit words and the wording editor, loaded only behind it, are left out of the build altogether.
`test/app/dev/release.test.ts` builds the webview as `tauri build` does and looks for them, and
checks that a development build has them, so the search is shown to work. In the dev server the
button still waits for the shell to say dev mode is on, and the shell refuses to read or write
content outside a debug build started with `npm run app:dev` (ADR-0027).

## Removing it

Delete `app/src/dev/edit-words.ts`, `marks.ts`, `locations.ts` and `sources.ts` with the rest of
`app/src/dev/`, and their tests in `test/app/dev/`. Then remove the lines marked
`DEV-TOOLS (ADR-0029)` (`git grep -n "ADR-0029"` lists them):

- `app/src/data/client.ts`: `devSend`, and `createClient`'s wrapper back to `invoke` itself.
- `app/src/logic/content-files.ts`: `devContent`, `plainContentText` (back into `contentText`), and
  the `import.meta.hot` block with `LOADED`.
