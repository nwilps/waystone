# The wording editor, and the change list for Claude

*Asked for by Noah on 2026-12-11; built by an agent, for Noah to review. Adds to ADR-0004 (the
interface's own words now live in `content/interface/`) and to ADR-0022 (a third dev tool, removed
with the others).*

*Removed by ADR-0033 (2026-12-16): the wording editor is gone, and Edit words writes the change
list's flags. The change list, its format and the shell's two commands stay.*

*ADR-0029 adds Edit words, changing words where they stand, and upgrades this editor's list as its
fallback: plain-English places, a search, the preview's outline, and an Advanced section. Saving
no longer makes the dev server load the paper again.*

*Noted 2026-12-14: the line above a step's heading may be emptied. See the note at the end. Later
the same day that line was removed altogether (ADR-0030's third-round note), and `MAY_BE_EMPTY` with it.*

**Why.** Waystone asks people to reflect on being human, so its words have to sound human. Words
an AI drafts are often nearly right, and slightly off in ways only a person notices. Noah is the
final human editor: AI may draft, but he approves, changes or vetoes every word. The wording editor
is his tool for that. It changes words only. Anything bigger (deleting, merging or moving a screen,
or a new kind of card) he writes down for Claude to build.

## Every word in a content file first

Before this, the meetings' scripts, questions, glossary and nudges were in `content/`, but the
interface's own words weren't: labels, buttons, hints, empty states, accessible names, and the
sentences around a name or a number. These now live in `content/interface/`, in four files:

- `onboarding.txt`: the onboarding's screens.
- `meetings.txt`: the quarterly and yearly meetings, the plan editor and the report.
- `shared.txt`: pieces both use (the stepper, the felt slider, the goal form, memory prompts, the
  stone).
- `everyday.txt`: the dashboard, check-ins, Settings, Past, Memories and the calendar.

Each is in the content format: a `[key]` line, then the words on one line, with `{placeholders}`
filled in by the code (`logic/copy.ts`). A key names where the words are used: `levels.core-detail`,
`common.leave`. The move changed no words. A test per file compares every key with the literal it
replaced, `test/app/copy/keys.test.ts` checks that each key the code asks for exists and that each
key in a file is used, and the existing screen tests pass unchanged.

Screens now read a content file when they draw, not when the app loads, through
`logic/content-files.ts`. That is what lets the editor's preview show unsaved words.

## What it covers

It is in the Dev menu (`npm run app:dev`), next to the flow map. Its list is:

- **The onboarding, the quarterly meeting and the yearly meeting**, each step in the flow's order,
  taken from the flow map (`flowMap`). The list follows the faith preference chosen at the top.
  Each step holds its script's section, its question with its follow-ups, its own interface words
  (the keys named after the step), and the shared pieces it shows (`SHARED_ON` in
  `dev/wording-screens.ts`).
- **The rest of the app**: the interface words no step shows, grouped by their key's first part
  (Dashboard, Settings, Plan…).
- **Whole files**: every content file, opened whole: scripts, prompts, questionnaires, pools, the
  glossary, the nudges and the interface files. No line of words is out of reach, and a test
  checks it.
- **Mockup cards** and **Not editable here**, described below.

Each line of words gets a big field, labelled with what it is (heading, paragraph, question,
follow-up…) and its line number. Its `+ ` or `= ` marker and quiet `@tags` are kept out of the
field and stay as they were. The list marks anything not yet saved, and one Save writes every
change. Beside the fields is a **preview**. For a meeting's step it is the real screen, opened like
the flow map's "Jump here" in a scratch copy in memory, with the unsaved words lent to it
(`unsavedContent`). Everything else shows its words as they will read. A Syntax help button opens
the cheat sheet over the editor and closes again.

## Saving

Saving writes straight into the repo's `content/`, in the working tree the dev app was built from
(`CARGO_MANIFEST_DIR/../content`). It goes through the dev command `dev_write_content` in
`src-tauri/src/dev_wording.rs`, and `dev_read_content` reads the files.

- **A file is kept as its lines**, each with its own line end (`dev/wording.ts`). A save with no
  edits writes the same bytes, and a save never touches a line Noah didn't edit except for the
  quiet corrections below. A test round-trips every content file.
- **Quiet corrections**: stray spaces trimmed, a line break typed into a field joined into one
  line, a `+ ` or `= ` typed twice dropped, a hand-written `+word` given its space, and mixed line
  ends made one kind. Nothing is said about them.
- **Checked with the real parsers.** An edit may change words, never how a file reads. A line that
  is empty, starts with `#`, looks like a `[section]`, ends in what would read as an `@tag`, turns
  a question into a follow-up or a paragraph into a heading, or uses a placeholder nothing fills in
  is refused. The message says which line and what to do, in plain English, and nothing is
  written. As a backstop, the whole file is parsed before and after, and any other difference is
  refused too.
- **The shell guards where it goes.** Both commands refuse outside dev mode, like every dev
  command. A path is a relative one of lowercase names inside `content/`: no `..`, no absolute
  path, no backslash, no symbolic link, nothing in `brand/`. Only `.txt` files that already exist
  can be written, plus `editor-changes.md`. A write names the text it expects on disk and is
  refused if the file has changed since (a hand edit in between). Several files are checked
  together and then written, each through a temporary file and a rename.
- **The dev server reloads** the paper when a content file changes. The editor keeps where it was in
  the session's storage and opens there again, saying "Saved."

## The change list: `content/editor-changes.md`

The app never reads this file. It is for Claude, in a later session, and Noah can edit it by hand.
The editor writes it, and its reader (`dev/changes.ts`) is forgiving.

```
# Changes for Claude
(free text, kept as written)

## Flagged screens

### onboarding/levels
- Action: merge
- With: onboarding/levels-intro
- Screen: The onboarding: Levels
- Note: Say it once.
  A note can run on, indented.
- Date: 2026-12-11

## Mockup cards

### Read more
- Group: goal-kinds
- Icon: book-open
- Description: Pages, chapters or whole books.
- Examples:
  - Read twelve books this year
- Note: A fifth kind, perhaps.
- Date: 2026-12-11
```

- **One `###` section per flagged screen, keyed by the screen's id**: `<flow>/<step>` as the app
  records the step (`onboarding/levels`, `quarterly/question:2`, `yearly/close`), or
  `app/<part>` for the rest of the app (`app/dashboard`). A question step's number depends on the
  faith preference, so `Screen:` repeats its name, so Claude can check it.
- **Action** is `delete`, `merge` (with `With:`, the other screen's id), `move` (with `To:`,
  `before <id>` or `after <id>`) or `change` (the note says what). Each has a free `Note:` for
  Claude and a `Date:`. A flag changes no code and no flow. The editor's list and the flow map show
  a marker on a flagged screen, and the editor can clear it.
- **Mockup cards**, one `###` section per card titled with the card's title, in order: `Group:`
  (`goal-kinds`, the first use, but any name works), `Icon:` (a Lucide name, checked against the
  `lucide` package, with a searchable picker and a live preview), `Description:` (one line),
  `Examples:` (one `  - ` line each) and `Note:` for Claude. They are drawn like the real goal-kind
  cards (`.kind-card`), and can be edited, reordered and removed.
- **Reading is forgiving**: headings and field names in any case, `*` or no bullet, `**bold**`
  names, examples on one line split by `;`, "merge with x" or "remove" as an action. Unknown fields
  and sections are kept and written back.

## The syntax cheat sheet

The editor's Syntax help and `docs/content-syntax.md` are made from one list
(`dev/cheat-sheet.ts`), written from the parsers' code. A test reads every example with the real
parsers, and fails if the Markdown file differs from the list.

## Not editable here

Some words on the paper stay in code: they are data, assembled at run time, or not words. The
editor lists them under "Not editable here" with the reason (`NOT_EDITABLE` in
`dev/wording-screens.ts`):

- Reasons saved with a change ("Removed while setting up the first meeting.").
- "Picture the end of …" and other prompts that saved answers are matched by.
- Suggested area and Signal names, and "X and Y" for a combined area: they become saved names.
- Stored values shown as they are: Core, Important, Light, Medium, daily, weekly, week, month.
- Month and weekday names, quarter labels, number and date formats, "the past year".
- Tradition names, made from the tag (`@faith:christian` becomes Christian).
- Your own words: names, notes, answers, memories, goals, stones.
- Punctuation that joins pieces (` · `, `: `, `/`, `–` for no score).
- The report's Markdown structure. Its sentences are editable.
- Messages from the Rust shell. It doesn't read `content/`.
- The ASCII title in `content/brand/`, kept byte for byte.
- The dev tools' own words.

A few constants are read once when the app starts, because existing tests compare them as plain
strings: `FAITH_QUESTION`, `NO_GOAL_YET`, `WATCHING`, `SPLIT_OR_COMBINE`, `WATCHED_WORDS` and
`ALL_WATCHED_WORDS`. The screens read the same words fresh through functions, so the preview
follows them. Only those exported constants lag until a reload.

Two edits in `interface/meetings.txt` change more than words on the paper:
`report.file-yearly` and `report.file-quarterly` name future report files.

## Removing it

Delete, with the other dev tools (ADR-0022):

- `app/src/dev/wording.ts`, `wording-screen.ts`, `wording-screens.ts`, `changes.ts` and
  `cheat-sheet.ts` (they go with `app/src/dev/`), and their tests in `test/app/dev/`.
- `src-tauri/src/dev_wording.rs`.
- `content/editor-changes.md`, once Claude has worked through it, and `docs/content-syntax.md`
  (or keep it, written out by hand).

Then remove the lines marked `DEV-TOOLS (ADR-0027)` (`git grep -n "ADR-0027"` lists them):

- `src-tauri/src/lib.rs`: `pub mod dev_wording;` and the two `dev_wording::…` lines.
- `src-tauri/src/dev.rs`: `require` can go back to private.
- `app/src/data/client.ts`: `devReadContent` and `devWriteContent`.
- `app/src/logic/content-files.ts`: `unsavedContent` and its use in `contentText`.
- `test/app/client.test.ts`: `dev_wording` in the pattern can stay; it matches nothing.

The interface's words in `content/interface/` stay. They are part of the app now.

## Note, 2026-12-14: the line above a step's heading may be emptied

Asked for by Noah. The small line above a step's heading ("First half: looking back", and a
meeting's) may be emptied in the wording editor, or with Edit words; it then isn't shown, leaving
no gap. Before, every empty line was refused ("is empty. Put some words back."), and a key left with
no words would also have read as a change to the file's shape. Only these keys may be empty
(`MAY_BE_EMPTY` in `app/src/logic/copy.ts`); every other line still needs words. An emptied key
keeps its blank line under it, which the editor still lists, so it can be filled again.

Later the same day the line itself went (ADR-0030's third-round note): no key may be empty again.
