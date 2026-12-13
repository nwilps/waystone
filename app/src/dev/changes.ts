/**
 * DEV-TOOLS (ADR-0027): the change list, `content/editor-changes.md`, where
 * the wording editor keeps what Noah wants changed beyond words: screens
 * flagged to delete, merge, move or change, and mockup cards for new option
 * cards. Nothing in it changes the app; Claude works through it in a later
 * session. Temporary. Pure: no DOM.
 *
 * The format is plain Markdown that reads well and can be edited by hand:
 *
 *     ## Flagged screens
 *
 *     ### onboarding/levels
 *     - Action: merge
 *     - With: onboarding/levels-intro
 *     - Screen: Levels
 *     - Note: Say it once.
 *     - Date: 2026-12-11
 *
 *     ## Mockup cards
 *
 *     ### Read more
 *     - Group: goal-kinds
 *     - Icon: book-open
 *     - Description: Pages, chapters or whole books.
 *     - Examples:
 *       - Read twelve books this year
 *     - Note: A fifth kind, perhaps.
 *     - Date: 2026-12-11
 *
 * Reading is forgiving: headings and field names in any letter case, `*` or
 * no bullet, `**bold**` names, a note running on over several lines,
 * examples on one line split by `;`, "merge with x" as an action. Anything
 * it doesn't know is kept and written back as it was found.
 */

import { currentDay } from "../logic/today.ts";

export type Action = "delete" | "merge" | "move" | "change";
export const ACTIONS: readonly Action[] = ["delete", "merge", "move", "change"];

export const ACTION_WORDS: Readonly<Record<Action, string>> = {
  delete: "Delete",
  merge: "Merge with another screen",
  move: "Move to another place",
  change: "Change",
};

export interface Flag {
  /** The screen's id: `onboarding/levels`, `quarterly/question:2`, `app/dashboard`. */
  readonly screen: string;
  /** One of `ACTIONS`, or whatever was written by hand. */
  readonly action: string;
  /** For a merge: the other screen's id. */
  readonly with: string | null;
  /** For a move: `before <id>` or `after <id>`. */
  readonly to: string | null;
  /** The screen's name when it was flagged, so the id can be checked. */
  readonly name: string | null;
  readonly note: string;
  readonly date: string;
  /** Fields this file doesn't know, kept as written. */
  readonly extra: readonly (readonly [string, string])[];
}

export interface Card {
  readonly title: string;
  /** What kind of cards it sketches: `goal-kinds` for now. */
  readonly group: string;
  /** A Lucide icon's name, as lucide.dev writes it: `book-open`. */
  readonly icon: string;
  readonly description: string;
  readonly examples: readonly string[];
  readonly note: string;
  readonly date: string;
  readonly extra: readonly (readonly [string, string])[];
}

export interface ChangeList {
  /** Everything above the first `##` heading, kept as written. */
  readonly intro: string;
  readonly flags: readonly Flag[];
  readonly cards: readonly Card[];
  /** Any other `##` section, kept as written. */
  readonly rest: string;
}

export const CHANGE_LIST_PATH = "editor-changes.md";
export const DEFAULT_GROUP = "goal-kinds";

const INTRO = [
  "# Changes for Claude",
  "",
  "Noah's notes from the wording editor (ADR-0027), for Claude to work through in a later",
  "session. Nothing here changes the app by itself. Edit it by hand as you like: one `###`",
  "section per flagged screen, keyed by the screen's id, and one per mockup card. The format",
  "is explained in docs/content-syntax.md.",
  "",
].join("\n");

export const emptyChangeList = (): ChangeList => ({ intro: INTRO, flags: [], cards: [], rest: "" });

// ---------------------------------------------------------------- reading

const FIELD_NAMES: Readonly<Record<string, string>> = {
  action: "action",
  with: "with",
  "merge with": "with",
  into: "with",
  to: "to",
  "move to": "to",
  position: "to",
  destination: "to",
  screen: "name",
  name: "name",
  note: "note",
  notes: "note",
  "note to claude": "note",
  date: "date",
  group: "group",
  icon: "icon",
  description: "description",
  example: "examples",
  examples: "examples",
};

/** A `- Name: value` line, forgiving: `*` or no bullet, `**Name:**`, any case. */
function fieldOf(line: string): { name: string; known: string | null; value: string; indent: number } | null {
  const match = /^(\s*)(?:[-*+]\s+)?\**([A-Za-z][A-Za-z ]*?)\**\s*:\**\s*(.*)$/.exec(line);
  if (!match) return null;
  const name = match[2]!.trim();
  return { name, known: FIELD_NAMES[name.toLowerCase()] ?? null, value: match[3]!.trim(), indent: match[1]!.length };
}

const bare = (id: string) => id.trim().replace(/^`(.*)`$/, "$1").trim();

interface Block {
  readonly title: string;
  readonly fields: Map<string, string>;
  readonly examples: string[];
  readonly extra: [string, string][];
}

/** The `###` blocks of one `##` section. */
function blocksOf(lines: readonly string[]): Block[] {
  const out: Block[] = [];
  let block: Block | null = null;
  let last: string | null = null;
  for (const line of lines) {
    const heading = /^###\s+(.*)$/.exec(line);
    if (heading) {
      block = { title: bare(heading[1]!), fields: new Map(), examples: [], extra: [] };
      out.push(block);
      last = null;
      continue;
    }
    if (!block || line.trim() === "") continue;
    const field = fieldOf(line);
    // A sub-bullet under Examples is one example.
    const sub = /^\s+[-*+]\s+(.*)$/.exec(line);
    if (last === "examples" && sub && (!field || field.indent > 0)) {
      block.examples.push(sub[1]!.trim());
      continue;
    }
    if (field && field.known) {
      last = field.known;
      if (field.known === "examples") block.examples.push(...field.value.split(";").map((e) => e.trim()).filter(Boolean));
      else block.fields.set(field.known, field.value);
      continue;
    }
    if (field && field.indent === 0) {
      block.extra.push([field.name, field.value]);
      last = null;
      continue;
    }
    // Anything else runs on from the field above: a note over several lines.
    const text = line.replace(/^\s*[-*+]?\s*/, "").trimEnd();
    if (last && last !== "examples") block.fields.set(last, [block.fields.get(last), text].filter(Boolean).join("\n"));
    else block.extra.push(["", text]);
  }
  return out;
}

/** An action as written by hand: "Merge with x", "remove", "MOVE after y". */
function actionOf(written: string): { action: string; target: string | null } {
  const words = written.trim();
  const lower = words.toLowerCase();
  const first = lower.split(/\s+/)[0] ?? "";
  const after = (pattern: RegExp) => words.replace(pattern, "").trim() || null;
  if (["delete", "remove", "cut", "drop"].includes(first)) return { action: "delete", target: null };
  if (first === "merge") return { action: "merge", target: after(/^merge(\s+(with|into))?/i) };
  if (first === "move") return { action: "move", target: after(/^move(\s+to)?/i) };
  if (["change", "edit", "rewrite", "rework"].includes(first)) return { action: "change", target: null };
  return { action: words || "change", target: null };
}

const today = currentDay;

export function parseChangeList(text: string): ChangeList {
  if (text.trim() === "") return emptyChangeList();
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const firstSection = lines.findIndex((l) => /^##\s/.test(l));
  const intro = firstSection < 0 ? text : lines.slice(0, firstSection).join("\n").replace(/\n*$/, "\n");
  const flags: Flag[] = [];
  const cards: Card[] = [];
  const rest: string[] = [];
  if (firstSection >= 0) {
    let i = firstSection;
    while (i < lines.length) {
      const end = lines.findIndex((l, at) => at > i && /^##\s/.test(l));
      const section = lines.slice(i, end < 0 ? lines.length : end);
      const title = section[0]!.replace(/^##\s+/, "").trim().toLowerCase();
      if (title.startsWith("flagged")) {
        for (const b of blocksOf(section.slice(1))) {
          const written = actionOf(b.fields.get("action") ?? "change");
          flags.push({
            screen: b.title,
            action: written.action,
            with: b.fields.get("with") || (written.action === "merge" ? written.target : null) || null,
            to: b.fields.get("to") || (written.action === "move" ? written.target : null) || null,
            name: b.fields.get("name") || null,
            note: b.fields.get("note") ?? "",
            date: b.fields.get("date") || today(),
            extra: b.extra,
          });
        }
      } else if (title.startsWith("mockup")) {
        for (const b of blocksOf(section.slice(1))) {
          cards.push({
            title: b.title,
            group: b.fields.get("group") || DEFAULT_GROUP,
            icon: (b.fields.get("icon") ?? "").trim().toLowerCase(),
            description: b.fields.get("description") ?? "",
            examples: b.examples,
            note: b.fields.get("note") ?? "",
            date: b.fields.get("date") || today(),
            extra: b.extra,
          });
        }
      } else rest.push(...section);
      i = end < 0 ? lines.length : end;
    }
  }
  return { intro, flags, cards, rest: rest.join("\n").replace(/\n*$/, rest.length ? "\n" : "") };
}

// ---------------------------------------------------------------- writing

/** A value over several lines: the first after the name, the rest indented under it. */
const multi = (name: string, value: string) => {
  const [first, ...more] = value.split("\n");
  return [`- ${name}: ${first ?? ""}`.trimEnd(), ...more.map((l) => `  ${l}`.trimEnd())];
};
const extras = (extra: Flag["extra"]) => extra.map(([name, value]) => (name ? `- ${name}: ${value}` : `  ${value}`).trimEnd());

export function serialiseChangeList(list: ChangeList): string {
  const out: string[] = [list.intro.replace(/\n*$/, ""), "", "## Flagged screens", ""];
  for (const f of list.flags) {
    out.push(`### ${f.screen}`, `- Action: ${f.action}`);
    if (f.with) out.push(`- With: ${f.with}`);
    if (f.to) out.push(`- To: ${f.to}`);
    if (f.name) out.push(`- Screen: ${f.name}`);
    out.push(...multi("Note", f.note), `- Date: ${f.date}`, ...extras(f.extra), "");
  }
  out.push("## Mockup cards", "");
  for (const c of list.cards) {
    out.push(`### ${c.title}`, `- Group: ${c.group}`, `- Icon: ${c.icon}`, `- Description: ${c.description}`.trimEnd(), "- Examples:", ...c.examples.map((e) => `  - ${e}`), ...multi("Note", c.note), `- Date: ${c.date}`, ...extras(c.extra), "");
  }
  if (list.rest) out.push(list.rest.replace(/\n*$/, ""), "");
  return out.join("\n");
}

// ---------------------------------------------------------------- changing it

/** The flag on a screen, if any. */
export const flagOf = (list: ChangeList, screen: string) => list.flags.find((f) => f.screen === screen) ?? null;

/** Flags a screen, replacing any flag it had, in place. */
export function setFlag(list: ChangeList, flag: Omit<Flag, "date" | "extra"> & { date?: string }): ChangeList {
  const old = flagOf(list, flag.screen);
  const next: Flag = { extra: old?.extra ?? [], ...flag, date: flag.date ?? today() };
  const flags = old ? list.flags.flatMap((f) => (f.screen !== flag.screen ? [f] : f === old ? [next] : [])) : [...list.flags, next];
  return { ...list, flags };
}

export const clearFlag = (list: ChangeList, screen: string): ChangeList => ({ ...list, flags: list.flags.filter((f) => f.screen !== screen) });

export function saveCard(list: ChangeList, index: number | null, card: Omit<Card, "date" | "extra"> & { date?: string }): ChangeList {
  const old = index === null ? null : list.cards[index] ?? null;
  const next: Card = { extra: old?.extra ?? [], ...card, date: card.date ?? today() };
  const cards = [...list.cards];
  if (old) cards[index!] = next;
  else cards.push(next);
  return { ...list, cards };
}

export function moveCard(list: ChangeList, index: number, by: -1 | 1): ChangeList {
  const to = index + by;
  if (to < 0 || to >= list.cards.length) return list;
  const cards = [...list.cards];
  [cards[index], cards[to]] = [cards[to]!, cards[index]!];
  return { ...list, cards };
}

export const removeCard = (list: ChangeList, index: number): ChangeList => ({ ...list, cards: list.cards.filter((_, i) => i !== index) });

/** A flag in a few words, for the editor's list and the flow map. */
export function flagWords(flag: Flag): string {
  const action = flag.action as Action;
  if (action === "merge") return `Merge${flag.with ? ` with ${flag.with}` : ""}`;
  if (action === "move") return `Move${flag.to ? ` ${flag.to}` : ""}`;
  if (action === "delete") return "Delete";
  if (action === "change") return "Change";
  return flag.action;
}

/** Why a flag can't be saved yet, or null. */
export function flagProblem(flag: Pick<Flag, "action" | "with" | "to" | "note">): string | null {
  if (flag.action === "merge" && !flag.with) return "Pick the screen to merge it with.";
  if (flag.action === "move" && !flag.to) return "Pick where it should go.";
  if (flag.action === "change" && !flag.note.trim()) return "Say what should change, in the note.";
  return null;
}
