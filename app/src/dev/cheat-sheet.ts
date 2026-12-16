/**
 * DEV-TOOLS (ADR-0027): the content files' syntax in plain English, for
 * `docs/content-syntax.md`, made from this one list. Every rule here is read off the real parsers
 * (`logic/content.ts`, `logic/copy.ts`, `logic/glossary.ts`,
 * `logic/faith.ts`, `logic/memories.ts`, `dev/changes.ts`), and a test parses
 * every example with them. Invented example words only. Pure: no DOM.
 */
import { DRAW } from "../logic/draw.ts";
import { SCRIPT_FILLS } from "./wording.ts";

export interface SyntaxRule {
  readonly id: string;
  readonly title: string;
  /** Plain-English paragraphs. `code` in backticks. */
  readonly says: readonly string[];
  /** A short example, as it would sit in a file. */
  readonly example: string;
  /** The kind of file the example belongs in, for the test. */
  readonly file: string;
}

const braces = (names: readonly string[]) => names.map((n) => `\`{${n}}\``).join(", ");

export const SYNTAX: readonly SyntaxRule[] = [
  {
    id: "files",
    title: "Which file holds what",
    says: [
      "`onboarding/script.txt` and `meetings/<kind>-script.txt` are scripts: what Waystone says at each moment of a meeting, one section a moment.",
      "`onboarding/day-one-prompts.txt` holds the reflections, asked in order. A meeting's questionnaire (`meetings/<kind>-questionnaire.txt`) is always asked, in order.",
      `A meeting's pool (\`meetings/<kind>-pool.txt\`) is drawn from at random: ${DRAW.count.quarterly} questions for a quarterly meeting, ${DRAW.count.yearly} for a yearly one, avoiding any asked at the last ${DRAW.avoidMeetings} meetings of the same kind while others remain.`,
      "`glossary.txt` holds the Waystone words' reminders, `memory-nudges.txt` the memory prompts' nudges, and `interface/*.txt` the interface's own words: labels, buttons, hints, empty states.",
      "`brand/` holds the ASCII title, kept byte for byte; Edit words leaves it alone.",
    ],
    example: "[a-moment]\nWhat Waystone says first.\nAnd then a second paragraph.",
    file: "onboarding/script.txt",
  },
  {
    id: "comments",
    title: "Comments, blank lines and # DRAFT",
    says: [
      "A line starting with `#` is a comment: Waystone never shows it. Blank lines are ignored too.",
      "`# DRAFT` at the top of a file is a comment like any other: a reminder that the words are placeholders, with no effect on the app.",
      "Spaces at the start and end of a line are ignored. Lines above the first section are ignored.",
    ],
    example: "# DRAFT: invented words for trying things out.\n\n[weather]\n# A note to self, never shown.\nWhat was the sky like today?",
    file: "meetings/quarterly-pool.txt",
  },
  {
    id: "sections",
    title: "Sections: [name]",
    says: [
      "A line that is a name in square brackets starts a section. Everything under it, up to the next section, belongs to it.",
      "In a script a section is one moment, named as the app knows it (`cairn`, `opening`). In a question file it is a bucket: a label that is never shown, and the pool's draw tries to take each question from a different bucket.",
      "In the glossary a section is the word; in the nudges it is `[nudges]`; in an interface file it is the words' key.",
    ],
    example: "[weather]\nWhat was the sky like today?\n\n[kitchen]\nWhat did you cook this week?",
    file: "meetings/quarterly-pool.txt",
  },
  {
    id: "lines",
    title: "One line, one thing",
    says: [
      "Every line of words under a section is one thing: in a script, one paragraph; in a question file, one question; in the nudges, one nudge.",
      "A line can be as long as it needs. Don't break a paragraph over two lines: that makes two paragraphs.",
    ],
    example: "[closing]\nThat's everything for today.\nThis is a new paragraph.",
    file: "meetings/quarterly-script.txt",
  },
  {
    id: "heading",
    title: "Headings: = ",
    says: [
      "In a script, a section's first line starting with `= ` (an equals sign and a space) is the screen's heading. Anywhere else, `= ` is just words.",
    ],
    example: "[cairn]\n= The heap of stones\nEvery walk adds a stone.",
    file: "onboarding/script.txt",
  },
  {
    id: "placeholders",
    title: "Placeholders: {name}",
    says: [
      "A word in curly braces is filled in when the screen is drawn. A placeholder Waystone doesn't know stays as written, so Edit words refuses it.",
      `The onboarding's script knows ${braces(SCRIPT_FILLS["onboarding/script.txt"]!)}. The meetings' scripts know ${braces(SCRIPT_FILLS["meetings/quarterly-script.txt"]!)}; in a quarterly meeting \`{year}\` is the quarter's label.`,
      "An interface file's words can use the placeholders their own line already has. Questions, nudges and glossary reminders aren't filled in at all.",
    ],
    example: "[opening]\nWelcome back, {name}. Let's look at {year}.",
    file: "onboarding/script.txt",
  },
  {
    id: "follow-ups",
    title: "Follow-ups: + ",
    says: [
      "In a question file, a line starting with `+ ` (a plus and a space) under a question is a follow-up: its own field on the same screen, saved as its own answer under the same bucket.",
      "The space matters: `+Who?` is read as a question of its own (Edit words adds the space quietly). A `+ ` line with no question above it in its bucket is read as a question.",
      "A question drawn from a pool brings its follow-ups with it.",
    ],
    example: "[weather]\nWhat was the sky like today?\n+ Who saw it with you?\n+ What did it make you think of?",
    file: "meetings/quarterly-pool.txt",
  },
  {
    id: "draw",
    title: "Drawn fields: [bucket] draw 4",
    says: [
      "A bucket line ending in `draw` and a number makes one screen. The bucket's first line is the screen's heading, not a field; its follow-ups are the set the fields are drawn from.",
      "`draw 4` draws four of them when the screen is first reached, and keeps them, so they stay the same after a break. Write the number only: \"4 of 8\" isn't a syntax; the 8 is simply how many follow-ups there are.",
    ],
    example: "[small-things] draw 2\nA few small things about the season.\n+ What smell do you remember?\n+ What sound?\n+ What taste?",
    file: "onboarding/day-one-prompts.txt",
  },
  {
    id: "tags",
    title: "Quiet tags: @spiritual, @faith, @faith:christian",
    says: [
      "A question or follow-up can end with one or more tags, each an `@` and lowercase letters, digits, `-` or `:`. Tags are never shown: they decide who is asked (ADR-0021). A tag on a bucket line tags every question under it.",
      "Untagged questions are for everyone. `@spiritual` goes to \"Spiritual, not religious\" and \"Include faith and God\"; `@faith` to \"Include faith and God\"; `@faith:<tradition>` to that tradition, on top of the faith questions. A question must be allowed by every one of its tags, and a tag Waystone doesn't know allows no one.",
      "A tradition is offered on the faith screen only while some question carries its tag. Tags are read only in question files: in a script, `@` is just words.",
    ],
    example: "[stillness] @spiritual\nWhere did you find quiet this year?\n+ Who did you pray for? @faith\nWhat did the season of lights mean to you? @faith:example-tradition",
    file: "meetings/yearly-pool.txt",
  },
  {
    id: "glossary",
    title: "The glossary",
    says: [
      "Each Waystone word is a section, written singular and lowercase; its reminder is the line under it. Lines under one word are joined with spaces into one reminder.",
      "The word is underlined wherever it appears after the screen that teaches it, in any letter case and with an \"s\" on the end, and the reminder shows on hover, focus or a tap.",
      "A word added in Edit words, by selecting it on the paper, has no screen to teach it, so it is underlined everywhere from then on, the first meeting included. Waystone's own words are listed in `app/src/logic/glossary.ts`.",
    ],
    example: "[waypoint]\nA place you stop on the way, to look around.",
    file: "glossary.txt",
  },
  {
    id: "nudges",
    title: "Memory nudges",
    says: [
      "One nudge per line under `[nudges]`, written to follow \"Perhaps\": the memory prompt shows \"Perhaps a small one.\" A full stop or ! at the end is dropped, so the sentence ends once.",
      "Each memory prompt's nudge is drawn when the meeting starts, and kept.",
    ],
    example: "[nudges]\na small one\none from a rainy day",
    file: "memory-nudges.txt",
  },
  {
    id: "interface",
    title: "The interface's words",
    says: [
      "Each interface file holds the words of one part of the app: a `[key]` line, then the words on one line. The key says where they are used: `levels.core` is on the Levels step, `common.` words on several.",
      "Spaces at either end are trimmed, so a space that joins two pieces stays in the code. Never rename a key: the app asks for it by name.",
    ],
    example: "[load.lighten]\nLet me lighten it\n\n[area-goals.change]\nChange {what}",
    file: "interface/onboarding.txt",
  },
  {
    id: "change-list",
    title: "The change list: editor-changes.md",
    says: [
      "Not read by the app: notes for Claude, written by the flag in Edit words' bar and fine to edit by hand. Under `## Flagged screens`, one `###` section per screen, keyed by the screen's id (`onboarding/levels`, `quarterly/question:2`, `app/dashboard`).",
      "Each has `- Action:` (delete, merge, move or change), for a merge `- With:` the other screen's id, for a move `- To:` before or after a screen's id, `- Screen:` its name, `- Note:` for Claude (it may run on over several indented lines) and `- Date:`.",
      "Under `## Mockup cards`, one `###` section per card, titled with the card's title: `- Group:`, `- Icon:` (a Lucide name, as lucide.dev writes it), `- Description:`, `- Examples:` with one `  - ` line each, `- Note:` and `- Date:`.",
      "Field names can be in any case, bullets can be `-` or `*`, examples can be on one line split by `;`. Anything else is kept as written.",
    ],
    example: "## Flagged screens\n\n### onboarding/levels\n- Action: merge\n- With: onboarding/levels-intro\n- Note: Say it once.\n- Date: 2026-12-11\n\n## Mockup cards\n\n### Read more\n- Group: goal-kinds\n- Icon: book-open\n- Description: Pages, chapters or whole books.\n- Examples:\n  - Read twelve books this year\n- Note: A fifth kind, perhaps.\n- Date: 2026-12-11",
    file: "editor-changes.md",
  },
  {
    id: "quiet-corrections",
    title: "What Edit words puts right by itself",
    says: [
      "When it saves, it trims stray spaces, joins a line break typed into one line, drops a `+ ` or `= ` typed twice, gives a hand-written `+` its space, and makes mixed line ends one kind. It changes no line you didn't touch beyond that.",
      "It refuses, saying which line and what to do, a line that is empty, starts with `#`, looks like a `[section]`, ends in what would read as an `@tag`, turns a question into a follow-up or a paragraph into a heading, or uses a placeholder nothing fills in.",
    ],
    example: "[weather]\nWhat was the sky like today?\n+ Who saw it with you?",
    file: "meetings/quarterly-pool.txt",
  },
];

/** The cheat sheet as Markdown: `docs/content-syntax.md` holds exactly this. */
export function syntaxMarkdown(): string {
  const out = [
    "# The content files' syntax",
    "",
    "How the text files in `content/` are written, in plain English. Made from the syntax list in",
    "`app/src/dev/cheat-sheet.ts` (ADR-0027) and checked against the real parsers by",
    "`test/app/dev/cheat-sheet.test.ts`; change it there, not here. The examples are invented.",
    "",
  ];
  for (const rule of SYNTAX) out.push(`## ${rule.title}`, "", ...rule.says.flatMap((p) => [p, ""]), "```", rule.example, "```", "");
  return out.join("\n");
}
