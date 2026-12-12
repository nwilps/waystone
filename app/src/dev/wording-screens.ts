/**
 * DEV-TOOLS (ADR-0027): what the wording editor lists, and which lines of
 * which content files each item holds. Temporary. Pure: no DOM.
 *
 * The meetings' screens come from the flow map (`flowMap`), so they are the
 * app's own steps in the app's own order. Each step holds its script's
 * section, its question with its follow-ups, and the interface's words for
 * it: the keys named after the step, and the shared pieces it shows. Words
 * no step claims are listed under the rest of the app, by their key's first
 * part, and every file can be opened whole, so no line is out of reach.
 */
import { CONTENT_PATHS, contentText } from "../logic/content-files.ts";
import type { Prompt } from "../logic/content.ts";
import { questionIndex } from "../logic/meetings.ts";
import { reflectIndex } from "../logic/onboarding.ts";
import { flowMap, SCRIPT_PATHS, type FlowKind, type FlowStep, type Preview } from "./flow-map.ts";
import { entriesOf, fileWords, kindOf, type Entry } from "./wording.ts";

export interface Part {
  readonly path: string;
  /** The lines of words this item shows, from 1, in the file's order. */
  readonly lines: readonly number[];
}

export type Group = FlowKind | "app";

export interface Screen {
  /** `onboarding/levels`, `quarterly/question:2`, `app/dashboard`: the change list's key. */
  readonly id: string;
  readonly title: string;
  readonly group: Group;
  readonly step: FlowStep | null;
  readonly parts: readonly Part[];
}

export const GROUP_WORDS: Readonly<Record<Group, string>> = {
  onboarding: "The onboarding",
  quarterly: "The quarterly meeting",
  yearly: "The yearly meeting",
  app: "The rest of the app",
};

/** Each flow's own interface file. */
const OWN_COPY: Readonly<Record<FlowKind, string>> = { onboarding: "interface/onboarding.txt", quarterly: "interface/meetings.txt", yearly: "interface/meetings.txt" };
const SHARED_COPY = "interface/shared.txt";

/** The shared pieces each step shows, by the step's base name. */
export const SHARED_ON: Readonly<Record<string, readonly string[]>> = {
  memory: ["memory"],
  felt: ["felt-slider"],
  "category-felt": ["felt-slider"],
  "felt-overall": ["felt-slider"],
  "felt-categories": ["felt-slider"],
  "felt-goals": ["felt-slider"],
  faith: ["faith"],
  vision: ["trajectory"],
  "ten-year": ["trajectory"],
  "five-year": ["trajectory"],
  "stones-near": ["stones"],
  "stones-far": ["stones"],
  direction: ["path"],
  "stones-intro": ["path"],
  "toward-ten": ["trajectory"],
  "toward-five": ["trajectory"],
  "area-goals": ["styles"],
  changes: ["goal-form", "styles"],
  targets: ["rating"],
  halfway: ["time"],
  "send-off": ["time"],
  review: ["stone", "time"],
  close: ["stone", "time"],
};

const baseOf = (step: string) => step.split(":")[0]!;
const keyBase = (section: string) => section.split(".")[0]!;

/** The script sections a step speaks from, as the screens read them. */
export function scriptSections(kind: FlowKind, step: string): string[] {
  const base = baseOf(step);
  if (kind === "onboarding") {
    const reflect = reflectIndex(step);
    if (reflect !== null) return reflect === 0 ? ["reflect"] : [];
    if (step === "review") return ["review", "review-felt", "reveal"];
    return [base];
  }
  const question = questionIndex(step);
  if (question !== null) return question === 0 ? ["questions"] : [];
  return [base];
}

const linesWhere = (path: string, keep: (e: Entry) => boolean): Part => ({ path, lines: entriesOf(path, contentText(path)).filter(keep).map((e) => e.line) });

/** A question's line and its follow-ups' lines in its file. */
function questionPart(path: string, prompt: Prompt): Part {
  const entries = entriesOf(path, contentText(path));
  const at = entries.findIndex((e) => e.role === "question" && e.section === prompt.bucket && e.words === prompt.text);
  if (at < 0) return { path, lines: [] };
  const lines = [entries[at]!.line];
  for (const e of entries.slice(at + 1)) {
    if (e.role !== "follow-up" || e.section !== prompt.bucket) break;
    lines.push(e.line);
  }
  return { path, lines };
}

const QUESTION_FILE: Readonly<Record<FlowKind, string>> = { onboarding: "onboarding/day-one-prompts.txt", quarterly: "meetings/quarterly-questionnaire.txt", yearly: "meetings/yearly-questionnaire.txt" };

function stepScreen(kind: FlowKind, step: FlowStep): Screen {
  const base = baseOf(step.step);
  const sections = scriptSections(kind, step.step);
  const parts: Part[] = [
    linesWhere(SCRIPT_PATHS[kind], (e) => sections.includes(e.section)),
    ...step.questions.map((q) => questionPart(QUESTION_FILE[kind], q)),
    linesWhere(OWN_COPY[kind], (e) => keyBase(e.section) === base),
    linesWhere(SHARED_COPY, (e) => (SHARED_ON[base] ?? []).includes(keyBase(e.section))),
  ];
  return { id: `${kind}/${step.step}`, title: step.name, group: kind, step, parts: parts.filter((p) => p.lines.length > 0) };
}

/** Every item the editor lists, for one preview of the questions. */
export function screens(preview: Preview): Screen[] {
  const out: Screen[] = [];
  const claimed = new Set<string>();
  for (const section of flowMap(preview)) {
    for (const step of section.steps) {
      const screen = stepScreen(section.kind, step);
      out.push(screen);
      const base = baseOf(step.step);
      claimed.add(`${OWN_COPY[section.kind]}|${base}`);
      for (const piece of SHARED_ON[base] ?? []) claimed.add(`${SHARED_COPY}|${piece}`);
    }
  }
  // The rest: interface words no step shows, by their key's first part.
  const rest = new Map<string, Part[]>();
  for (const path of CONTENT_PATHS.filter((p) => kindOf(p) === "copy")) {
    const byBase = new Map<string, number[]>();
    for (const e of entriesOf(path, contentText(path))) {
      if (claimed.has(`${path}|${keyBase(e.section)}`)) continue;
      byBase.set(keyBase(e.section), [...(byBase.get(keyBase(e.section)) ?? []), e.line]);
    }
    for (const [base, lines] of byBase) rest.set(base, [...(rest.get(base) ?? []), { path, lines }]);
  }
  for (const [base, parts] of [...rest].sort(([a], [b]) => a.localeCompare(b))) {
    out.push({ id: `app/${base}`, title: titleOf(base), group: "app", step: null, parts });
  }
  return out;
}

const titleOf = (base: string) => (base.charAt(0).toUpperCase() + base.slice(1)).replace(/-/g, " ");

/** Every content file the editor can open whole, with what it holds. */
export const FILES: readonly { readonly path: string; readonly words: string }[] = CONTENT_PATHS.filter((p) => kindOf(p) !== null).map((path) => ({ path, words: fileWords(path) }));

/**
 * The words on the paper that can't be changed here, and why (ADR-0027).
 * Each is either part of the data, assembled at run time, or not words.
 */
export const NOT_EDITABLE: readonly { readonly what: string; readonly why: string }[] = [
  { what: "Reasons saved with a change (\"Removed while setting up the first meeting.\", \"Combined into … while setting up the first meeting.\")", why: "They are written into your records as they happen, so they are part of the data, not the interface." },
  { what: "\"Picture the end of …\" on the goals step, and every question's own text once answered", why: "Saved answers are found again by these exact words: changing them in code would lose the answers' place. The questions themselves are editable in their files; an edit applies to future meetings." },
  { what: "The suggested area names (Health, Career …), the suggested Signals (Energy, Mood, Sleep) and the combined name \"X and Y\"", why: "A chosen one is saved as the area's or Signal's name." },
  { what: "Level, priority, cadence and period words shown as stored (Core, Important, Light, Medium, daily, weekly, week, month …)", why: "They are the stored values themselves, shown as they are." },
  { what: "Month and weekday names, quarter labels (\"Q1 2027\"), number and date formats, \"the past year\"", why: "Formats built at run time, some kept in saved reports; a question for localisation, not wording." },
  { what: "Tradition names on the faith screen (\"Christian\")", why: "Made from the tag at run time: @faith:christian becomes Christian." },
  { what: "Names, notes, answers, memories, goals and stones", why: "Your own words, from the data." },
  { what: "Punctuation that joins pieces (\" · \", \": \", \", \", \"/\", \"–\" for no score, the quotes around a goal kind's example)", why: "Symbols between pieces, not words." },
  { what: "The report's Markdown (headings' #, tables, check boxes)", why: "The report's structure; its sentences are editable in interface/meetings.txt." },
  { what: "Messages from the shell (\"The file couldn't be written …\", backup problems)", why: "Said by the Rust shell, which doesn't read content/." },
  { what: "The ASCII title in content/brand/", why: "Kept byte for byte as Noah made it." },
  { what: "The dev tools' own words (Dev menu, flow map, this editor)", why: "Temporary tools, removed with app/src/dev/." },
];
