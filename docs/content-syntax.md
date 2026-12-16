# The content files' syntax

How the text files in `content/` are written, in plain English. Made from the syntax list in
`app/src/dev/cheat-sheet.ts` (ADR-0027) and checked against the real parsers by
`test/app/dev/cheat-sheet.test.ts`; change it there, not here. The examples are invented.

## Which file holds what

`onboarding/script.txt` and `meetings/<kind>-script.txt` are scripts: what Waystone says at each moment of a meeting, one section a moment.

`onboarding/day-one-prompts.txt` holds the reflections, asked in order. A meeting's questionnaire (`meetings/<kind>-questionnaire.txt`) is always asked, in order.

A meeting's pool (`meetings/<kind>-pool.txt`) is drawn from at random: 3 questions for a quarterly meeting, 5 for a yearly one, avoiding any asked at the last 4 meetings of the same kind while others remain.

`glossary.txt` holds the Waystone words' reminders, `memory-nudges.txt` the memory prompts' nudges, and `interface/*.txt` the interface's own words: labels, buttons, hints, empty states.

`brand/` holds the ASCII title, kept byte for byte; Edit words leaves it alone.

```
[a-moment]
What Waystone says first.
And then a second paragraph.
```

## Comments, blank lines and # DRAFT

A line starting with `#` is a comment: Waystone never shows it. Blank lines are ignored too.

`# DRAFT` at the top of a file is a comment like any other: a reminder that the words are placeholders, with no effect on the app.

Spaces at the start and end of a line are ignored. Lines above the first section are ignored.

```
# DRAFT: invented words for trying things out.

[weather]
# A note to self, never shown.
What was the sky like today?
```

## Sections: [name]

A line that is a name in square brackets starts a section. Everything under it, up to the next section, belongs to it.

In a script a section is one moment, named as the app knows it (`cairn`, `opening`). In a question file it is a bucket: a label that is never shown, and the pool's draw tries to take each question from a different bucket.

In the glossary a section is the word; in the nudges it is `[nudges]`; in an interface file it is the words' key.

```
[weather]
What was the sky like today?

[kitchen]
What did you cook this week?
```

## One line, one thing

Every line of words under a section is one thing: in a script, one paragraph; in a question file, one question; in the nudges, one nudge.

A line can be as long as it needs. Don't break a paragraph over two lines: that makes two paragraphs.

```
[closing]
That's everything for today.
This is a new paragraph.
```

## Headings: = 

In a script, a section's first line starting with `= ` (an equals sign and a space) is the screen's heading. Anywhere else, `= ` is just words.

```
[cairn]
= The heap of stones
Every walk adds a stone.
```

## Placeholders: {name}

A word in curly braces is filled in when the screen is drawn. A placeholder Waystone doesn't know stays as written, so Edit words refuses it.

The onboarding's script knows `{name}`, `{year}`, `{next-year}`. The meetings' scripts know `{name}`, `{quarter}`, `{next-quarter}`, `{year}`, `{next-year}`; in a quarterly meeting `{year}` is the quarter's label.

An interface file's words can use the placeholders their own line already has. Questions, nudges and glossary reminders aren't filled in at all.

```
[opening]
Welcome back, {name}. Let's look at {year}.
```

## Follow-ups: + 

In a question file, a line starting with `+ ` (a plus and a space) under a question is a follow-up: its own field on the same screen, saved as its own answer under the same bucket.

The space matters: `+Who?` is read as a question of its own (Edit words adds the space quietly). A `+ ` line with no question above it in its bucket is read as a question.

A question drawn from a pool brings its follow-ups with it.

```
[weather]
What was the sky like today?
+ Who saw it with you?
+ What did it make you think of?
```

## Drawn fields: [bucket] draw 4

A bucket line ending in `draw` and a number makes one screen. The bucket's first line is the screen's heading, not a field; its follow-ups are the set the fields are drawn from.

`draw 4` draws four of them when the screen is first reached, and keeps them, so they stay the same after a break. Write the number only: "4 of 8" isn't a syntax; the 8 is simply how many follow-ups there are.

```
[small-things] draw 2
A few small things about the season.
+ What smell do you remember?
+ What sound?
+ What taste?
```

## Quiet tags: @spiritual, @faith, @faith:christian

A question or follow-up can end with one or more tags, each an `@` and lowercase letters, digits, `-` or `:`. Tags are never shown: they decide who is asked (ADR-0021). A tag on a bucket line tags every question under it.

Untagged questions are for everyone. `@spiritual` goes to "Spiritual, not religious" and "Include faith and God"; `@faith` to "Include faith and God"; `@faith:<tradition>` to that tradition, on top of the faith questions. A question must be allowed by every one of its tags, and a tag Waystone doesn't know allows no one.

A tradition is offered on the faith screen only while some question carries its tag. Tags are read only in question files: in a script, `@` is just words.

```
[stillness] @spiritual
Where did you find quiet this year?
+ Who did you pray for? @faith
What did the season of lights mean to you? @faith:example-tradition
```

## The glossary

Each Waystone word is a section, written singular and lowercase; its reminder is the line under it. Lines under one word are joined with spaces into one reminder.

The word is underlined wherever it appears after the screen that teaches it, in any letter case and with an "s" on the end, and the reminder shows on hover, focus or a tap.

A word added in Edit words, by selecting it on the paper, has no screen to teach it, so it is underlined everywhere from then on, the first meeting included. Waystone's own words are listed in `app/src/logic/glossary.ts`.

```
[waypoint]
A place you stop on the way, to look around.
```

## Memory nudges

One nudge per line under `[nudges]`, written to follow "Perhaps": the memory prompt shows "Perhaps a small one." A full stop or ! at the end is dropped, so the sentence ends once.

Each memory prompt's nudge is drawn when the meeting starts, and kept.

```
[nudges]
a small one
one from a rainy day
```

## The interface's words

Each interface file holds the words of one part of the app: a `[key]` line, then the words on one line. The key says where they are used: `levels.core` is on the Levels step, `common.` words on several.

Spaces at either end are trimmed, so a space that joins two pieces stays in the code. Never rename a key: the app asks for it by name.

```
[load.lighten]
Let me lighten it

[area-goals.change]
Change {what}
```

## The change list: editor-changes.md

Not read by the app: notes for Claude, written by the flag in Edit words' bar and fine to edit by hand. Under `## Flagged screens`, one `###` section per screen, keyed by the screen's id (`onboarding/levels`, `quarterly/question:2`, `app/dashboard`).

Each has `- Action:` (delete, merge, move or change), for a merge `- With:` the other screen's id, for a move `- To:` before or after a screen's id, `- Screen:` its name, `- Note:` for Claude (it may run on over several indented lines) and `- Date:`.

Under `## Mockup cards`, one `###` section per card, titled with the card's title: `- Group:`, `- Icon:` (a Lucide name, as lucide.dev writes it), `- Description:`, `- Examples:` with one `  - ` line each, `- Note:` and `- Date:`.

Field names can be in any case, bullets can be `-` or `*`, examples can be on one line split by `;`. Anything else is kept as written.

```
## Flagged screens

### onboarding/levels
- Action: merge
- With: onboarding/levels-intro
- Note: Say it once.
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

## What Edit words puts right by itself

When it saves, it trims stray spaces, joins a line break typed into one line, drops a `+ ` or `= ` typed twice, gives a hand-written `+` its space, and makes mixed line ends one kind. It changes no line you didn't touch beyond that.

It refuses, saying which line and what to do, a line that is empty, starts with `#`, looks like a `[section]`, ends in what would read as an `@tag`, turns a question into a follow-up or a paragraph into a heading, or uses a placeholder nothing fills in.

```
[weather]
What was the sky like today?
+ Who saw it with you?
```
