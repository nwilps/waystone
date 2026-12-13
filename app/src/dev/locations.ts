/**
 * DEV-TOOLS (ADR-0029): where each line of words shows up, in plain English
 * ("Levels screen, button"), for Edit words and the wording editor's list.
 * Temporary. Pure: no DOM.
 *
 * What a line is (a button, a heading, words read aloud and never shown) is
 * read from how the app's own code uses its key: the code is passed in, so
 * the label can't drift from it. A key the code builds at run time falls
 * back to what its name says.
 */
import { STEP_NAMES } from "./flow-map.ts";
import { UNMARKED } from "./marks.ts";
import { kindOf, type Entry } from "./wording.ts";

export type Use = "button" | "heading" | "read-aloud" | "placeholder" | "hover" | "message" | "choice" | "label" | "quiet" | "text" | "empty" | "count" | "file" | "report" | "words";

const USE_WORDS: Readonly<Record<Use, string>> = {
  button: "button",
  heading: "heading",
  "read-aloud": "read aloud by screen readers, never shown",
  placeholder: "hint inside an empty box",
  hover: "shown when the pointer rests on it",
  message: "message when something needs fixing",
  choice: "choice in a list",
  label: "label",
  quiet: "quiet line of detail",
  text: "words on the paper",
  empty: "shown when there is nothing yet",
  count: "a count, said for one or for many",
  file: "the report file's name",
  report: "in the report",
  words: "words on the paper",
};

/** How the code uses each interface key, by `path|key`, and by the start of a key it builds (`area-goals.card-`). */
export interface Uses {
  readonly exact: ReadonlyMap<string, Use>;
  readonly prefixes: readonly { readonly path: string; readonly prefix: string; readonly use: Use }[];
}

/** The syntax just before a key's call, nearest first: what the words become. */
const CUES: readonly [RegExp, Use][] = [
  [/"aria-label":\s*$/, "read-aloud"],
  [/placeholder:\s*$/, "placeholder"],
  [/title:\s*$/, "hover"],
  [/(\.say\([^()]*|\bproblem:\s*|\bready: async \(\) => \([^()]*\(\)[^()]*)$/, "message"],
  [/(\bbutton\(\s*|\bsubmitText:\s*|\bskip: \{ text:\s*)$/, "button"],
  [/get (text|label|word)\(\) \{ return\s*$/, "choice"],
  [/(h\("h[1-6]",\s*\{[^{}]*\},\s*|\bsection\(\s*)$/, "heading"],
  [/h\("(label|legend|summary)",\s*\{[^{}]*\},\s*(h\("span",\s*\{[^{}]*\},\s*)?$/, "label"],
  [/h\("option",\s*\{[^{}]*\},\s*$/, "choice"],
  [/class:\s*"[^"]*(quiet|detail|hint|note|meaning)[^"]*"[^{}]*\},\s*$/, "quiet"],
  [/h\("(p|span|li|blockquote|strong|em|dd|dt|th|td)",\s*\{[^{}]*\},\s*$/, "text"],
];

/** The syntax before a call, without a template's opening (`${`), which changes nothing about where the words go. */
const cueOf = (before: string): Use | null => {
  const bare = before.replace(/`?\$\{\s*$/, "").replace(/`\s*$/, "");
  return CUES.find(([pattern]) => pattern.test(bare))?.[1] ?? null;
};

/** Reads every source file's calls to its copy functions. */
export function usesIn(sources: Readonly<Record<string, string>>): Uses {
  const exact = new Map<string, Use>();
  const prefixes: { path: string; prefix: string; use: Use }[] = [];
  for (const [file, text] of Object.entries(sources)) {
    const report = file.endsWith("/report.ts");
    const names = new Map([...text.matchAll(/\b(?:const|let)\s+(\w+)\s*=\s*copyFrom\("([^"]+)"\)/g)].map((m) => [m[1]!, m[2]!]));
    if (names.size === 0) continue;
    for (const m of text.matchAll(/\b(\w+)\(\s*(?:"([a-z0-9-]+\.[a-z0-9.-]+)"|`([a-z0-9-]+\.[a-z0-9.-]*)\$\{)/g)) {
      const path = names.get(m[1]!);
      if (!path) continue;
      const before = text.slice(Math.max(0, m.index! - 160), m.index!);
      const use = report && !m[2]?.startsWith("report.file-") ? "report" : cueOf(before);
      if (m[2]) {
        const key = `${path}|${m[2]}`;
        if (use && !exact.has(key)) exact.set(key, use);
        else if (!exact.has(key)) exact.set(key, guess(m[2]));
      } else prefixes.push({ path, prefix: m[3]!, use: use ?? "words" });
    }
  }
  return { exact, prefixes };
}

/** What a key's own name says it is, when the code doesn't. */
export function guess(key: string): Use {
  const own = key.slice(key.indexOf(".") + 1);
  if (key.startsWith("report.file-")) return "file";
  if (/(^|-)placeholder$/.test(own)) return "placeholder";
  if (/(^|-)(detail|hint)$/.test(own)) return "quiet";
  if (/(^|-)label$/.test(own)) return "label";
  if (/(missing|not-|too-|wrong|problem|different|^pick-)/.test(own)) return "message";
  if (/(^|-)(empty|none|nothing-yet)$|^no-/.test(own)) return "empty";
  if (/-(one|many)$/.test(own)) return "count";
  if (/(^|-)(title|heading)$/.test(own)) return "heading";
  return "words";
}

export function useOf(entry: Entry, uses: Uses): Use {
  const key = `${entry.path}|${entry.section}`;
  return uses.exact.get(key) ?? uses.prefixes.find((p) => p.path === entry.path && entry.section.startsWith(p.prefix))?.use ?? guess(entry.section);
}

/** Places that aren't a meeting's step, by a key's first part. */
const PLACES: Readonly<Record<string, string>> = {
  dashboard: "Dashboard",
  countdown: "Dashboard, the countdown",
  notices: "Dashboard notices",
  "check-in": "Daily check-in",
  "week-counts": "Week counts",
  calendar: "Calendar",
  "add-task": "Add a task",
  settings: "Settings",
  past: "Past view",
  memories: "Memories",
  dialog: "Every dialog",
  question: "Question screens",
  report: "The report",
  stepper: "Every meeting, the buttons under each step",
  trajectory: "Vision and year marks",
  path: "The picture of the path",
  stones: "Stepping stones",
  rating: "1–10 goals",
  stone: "The stone you lay",
  "goal-form": "The goal form",
  "felt-slider": "The felt-score slider",
  time: "Active time",
  styles: "Tracking styles",
  inputs: "Fields everywhere",
};

const FLOWS: Readonly<Record<string, string>> = {
  "onboarding/script.txt": "First meeting",
  "meetings/quarterly-script.txt": "Quarterly meeting",
  "meetings/yearly-script.txt": "Yearly meeting",
};

const QUESTION_FILES: Readonly<Record<string, string>> = {
  "onboarding/day-one-prompts.txt": "the first meeting's reflections",
  "meetings/quarterly-questionnaire.txt": "the quarterly questionnaire, always asked",
  "meetings/quarterly-pool.txt": "the quarterly pool, drawn at random",
  "meetings/yearly-questionnaire.txt": "the yearly questionnaire, always asked",
  "meetings/yearly-pool.txt": "the yearly pool, drawn at random",
};

const titled = (name: string) => (name.charAt(0).toUpperCase() + name.slice(1)).replace(/-/g, " ");

function placeOf(path: string, base: string): string {
  if (base === "common") return path.includes("onboarding") ? "Several first-meeting screens" : path.includes("meetings") ? "Several meeting screens" : "Several screens";
  const step = STEP_NAMES[base];
  if (step) return screenWords(step);
  return PLACES[base] ?? titled(base);
}

/** "Levels screen"; a name with a comma in it is quoted, so it reads as one name. */
const screenWords = (name: string) => (name.includes(",") ? `“${name}” screen` : `${name} screen`);

/** Where a line of words shows up, and what it is there, in a few plain words. */
export function locationOf(entry: Entry, uses: Uses): string {
  const kind = kindOf(entry.path);
  if (kind === "copy") {
    const base = entry.section.split(".")[0]!;
    if (UNMARKED.has(`${entry.path}|${entry.section}`) && entry.section !== "categories.number-words") return `${placeOf(entry.path, base)}, saved with your data as it is written`;
    const use = useOf(entry, uses);
    if (base === "report" && (use === "report" || use === "file")) return use === "file" ? "The report file's name" : "In the report";
    return `${placeOf(entry.path, base)}, ${USE_WORDS[use]}`;
  }
  if (kind === "script") {
    const place = STEP_NAMES[entry.section] ? screenWords(STEP_NAMES[entry.section]!) : titled(entry.section);
    return `${FLOWS[entry.path] ?? "A meeting"}, ${place}, ${entry.role === "heading" ? "heading" : "what Waystone says"}`;
  }
  if (kind === "prompts") {
    const tags = entry.tags.trim() ? ` (only for ${entry.tags.trim()})` : "";
    return `${entry.role === "follow-up" ? "Extra field under a question" : "Question"} in ${QUESTION_FILES[entry.path] ?? entry.path}${tags}`;
  }
  if (kind === "glossary") return `Reminder for “${entry.section}”, shown when the pointer rests on the underlined word`;
  if (kind === "nudges") return "Nudge under a memory prompt";
  return entry.path;
}

/**
 * Lines rarely needed, kept under Advanced: words never shown (read aloud,
 * the report file's name), and words saved with the data or read as a list.
 */
export function isAdvanced(entry: Entry, uses: Uses): boolean {
  if (kindOf(entry.path) !== "copy") return false;
  if (UNMARKED.has(`${entry.path}|${entry.section}`)) return true;
  const use = useOf(entry, uses);
  return use === "read-aloud" || use === "file";
}
