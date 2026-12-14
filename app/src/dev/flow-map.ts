/**
 * DEV-TOOLS (ADR-0022): the flow map, every step of the onboarding and the
 * two meetings in order, for critiquing the meetings from above. Temporary.
 *
 * The step lists are the app's own (`onboardingSteps`, `meetingSteps`, the
 * same ones resume uses), the words are read from `content/` with the same
 * parser, and the questions are filtered by the real faith rule, so the map
 * can't drift from the app. Only the step names and what the user enters at
 * each step are written here, and a test checks every step has both.
 * Pure: no DOM.
 */
import { plainContentText as contentText } from "../logic/content-files.ts";
import { copyFrom } from "../logic/copy.ts";
import type { NewMemorySpot } from "../data/types.ts";
import { parsePrompts, parseScript, parseSections, type Prompt } from "../logic/content.ts";
import { DRAW } from "../logic/draw.ts";
import { forPreference, preferenceOf, traditionName, type FaithPreference } from "../logic/faith.ts";
import { drawMemorySpots } from "../logic/memories.ts";
import { meetingDayOf, meetingSteps, questionIndex, type MeetingKind } from "../logic/meetings.ts";
import { halfOf, memoryIndex, onboardingSteps, reflectIndex } from "../logic/onboarding.ts";

export type FlowKind = "onboarding" | MeetingKind;

/** A preview: one person's faith preference, or every question with its tags. */
export type Preview = FaithPreference | "every";

export interface FlowStep {
  readonly kind: FlowKind;
  /** The step as the app records it ("reflect:0", "felt-overall"). */
  readonly step: string;
  readonly name: string;
  /** The onboarding's halves (0 before it begins, then 1 and 2), the yearly meeting's 1 and 2; null for the quarterly one. */
  readonly day: 0 | 1 | 2 | null;
  /** The script's paragraphs shown at this step, placeholders filled. */
  readonly script: readonly string[];
  /** The questions this step asks, each with its follow-ups. */
  readonly questions: readonly Prompt[];
  /** For a drawn question: the pool it is drawn from, for this preview. */
  readonly pool: readonly Prompt[] | null;
  /** What the user enters here. */
  readonly enters: string;
}

export interface FlowSection {
  readonly kind: FlowKind;
  readonly title: string;
  readonly steps: readonly FlowStep[];
}

/** Invented example values for the placeholders. */
export const EXAMPLE = { name: "Sam", year: "2026", quarter: "Q1 2027" } as const;

// Read when drawn, so the map (and the wording editor's preview, ADR-0027) shows the words as they are now.
const prompts = (path: string) => parsePrompts(contentText(path));
const PROMPTS = {
  get onboarding() {
    return prompts("onboarding/day-one-prompts.txt");
  },
  get quarterly() {
    return { questionnaire: prompts("meetings/quarterly-questionnaire.txt"), pool: prompts("meetings/quarterly-pool.txt") };
  },
  get yearly() {
    return { questionnaire: prompts("meetings/yearly-questionnaire.txt"), pool: prompts("meetings/yearly-pool.txt") };
  },
};
/** Where each script lives under `content/`. */
export const SCRIPT_PATHS: Readonly<Record<FlowKind, string>> = { onboarding: "onboarding/script.txt", quarterly: "meetings/quarterly-script.txt", yearly: "meetings/yearly-script.txt" };

const pick = (prompts: readonly Prompt[], preview: Preview) => (preview === "every" ? [...prompts] : forPreference(prompts, preview));

/**
 * Where the example memory prompts fall: a fixed draw, so the map reads the
 * same each time. A real meeting draws its own when it starts (ADR-0024).
 */
export function exampleSpotRows(questions: number): NewMemorySpot[] {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const nudges = parseSections(contentText("memory-nudges.txt")).flatMap((s) => s.lines);
  return drawMemorySpots(questions, nudges, random);
}

export const exampleSpots = (questions: number) => exampleSpotRows(questions).map((s) => s.position);

/** The preview to open on: the person's own preference once it is answered, every question before that. */
export function previewIndex(options: readonly { readonly preview: Preview }[], faith: FaithPreference["faith"] | null, tradition: string | null, traditions: readonly string[]): number {
  const every = options.findIndex((o) => o.preview === "every");
  if (faith === null) return every;
  const own = preferenceOf(faith, tradition, traditions);
  const at = options.findIndex((o) => o.preview !== "every" && o.preview.faith === own.faith && o.preview.tradition === own.tradition);
  return at >= 0 ? at : every;
}

/**
 * The previews worth offering: the three answers, and each tradition the
 * content has questions for, named in the faith screen's own words.
 */
export function previews(traditions: readonly string[]): { readonly label: string; readonly preview: Preview }[] {
  const t = copyFrom("interface/shared.txt");
  return [
    { label: t("faith.none"), preview: { faith: "none", tradition: null } },
    { label: t("faith.spiritual"), preview: { faith: "spiritual", tradition: null } },
    { label: `${t("faith.faith")}: ${t("faith.general")}`, preview: { faith: "faith", tradition: null } },
    ...traditions.map((tag) => ({ label: `${t("faith.faith")}: ${traditionName(tag)}`, preview: { faith: "faith", tradition: tag } as Preview })),
    { label: "Every question, with its tags", preview: "every" },
  ];
}

export const STEP_NAMES: Readonly<Record<string, string>> = {
  profile: "Name and birth date",
  faith: "Faith and spirituality",
  cairn: "The cairn",
  opening: "Opening",
  memory: "Memory prompt",
  felt: "How the year felt",
  halfway: "The halfway point, and the second half begins",
  "areas-intro": "What an area is",
  categories: "Areas",
  "category-felt": "How each area felt",
  levels: "Levels",
  direction: "Direction",
  vision: "The 30-year vision",
  "toward-ten": "Toward ten years",
  "ten-year": "The 10-year mark",
  "toward-five": "Toward five years",
  "five-year": "The 5-year mark",
  "stones-intro": "What a stepping stone is",
  "stones-near": "Stepping stones, now to five years",
  "stones-far": "Stepping stones, five to ten years",
  "goals-intro": "What a goal is",
  "area-goals": "Goals, one area a screen",
  focus: "The quarter's focus (optional)",
  order: "Order what matters (optional)",
  elevate: "Elevate a goal (optional)",
  load: "Load check",
  review: "Review, and lay the first stone",
  "felt-overall": "Felt score, overall",
  "felt-categories": "Felt scores, by area",
  "felt-goals": "Felt scores, by goal",
  commit: "Before the reveal",
  reveal: "The reveal",
  "send-off": "The halfway point",
  "day-two": "The second half begins",
  tasks: "Open tasks",
  targets: "Do the targets still fit?",
  changes: "Changes",
  close: "Close, and lay the stone",
};

const ENTERS: Readonly<Record<string, string>> = {
  profile: "Name (text) and birth date, typed as DD/MM/YYYY in three boxes, no picker.",
  faith: "The faith preference: one of three; with faith, a tradition.",
  cairn: "Nothing: reads.",
  opening: "Nothing: reads, then Begin.",
  reflect: "Free text: one field for the question and one for each follow-up, each saved as it is typed.",
  question: "Free text: one field for the question and one for each follow-up, each saved as it is typed.",
  memory: "One memory in a sentence (up to 240 characters), or Skip this one; a nudge drawn at random; Not on the dashboard. Its place is drawn when the meeting starts.",
  felt: "The felt-score slider: a draft, changeable until the first stone is laid.",
  halfway: "Nothing: shows the active time so far; Begin the second half. Reopened later, it says welcome back.",
  "areas-intro": "Nothing: reads.",
  categories: "Areas: picked from suggestions or named; two can be combined.",
  "category-felt": "One area a page: the slider, and an optional line on why. Drafts until the first stone.",
  levels: "Core, Important or Light for each area, as cards, a quiet hint under each level.",
  direction: "Nothing: reads, with a small picture of the path.",
  vision: "Free text: the whole-life line, then an optional line per area (Core open, Light folded).",
  "toward-ten": "Nothing: reads, with the 30-year vision quoted at the top.",
  "ten-year": "Free text: the whole-life line, then an optional line per area.",
  "toward-five": "Nothing: reads, with the 10-year mark quoted at the top.",
  "five-year": "Free text: the whole-life line, then an optional line per area.",
  "stones-intro": "Nothing: reads, with a small picture of the path.",
  "stones-near": "Up to three stepping stones between today and the 5-year mark, the 5-year mark quoted at the top, a short example under each field.",
  "stones-far": "Up to three stepping stones between the 5-year and 10-year marks, the 10-year mark quoted at the top, a short example under each field.",
  "goals-intro": "Nothing: reads.",
  "area-goals": "One area a screen: goals as rows, then six cards in one column, one short row each. Opening a card shows the goal's name and only that card's blanks as a fill-in sentence; one card is open at a time, kept with a plus. Each row can be changed or removed. No goal is fine: the area is watched.",
  focus: "One area to focus on this quarter, or No focus this quarter (the default).",
  order: "Optional: each goal in High, Medium or Low, all Medium to start; dragged, or moved with its up and down buttons.",
  elevate: "Optional: at most one goal elevated, or No, leave them as they are (the default).",
  load: "Nothing: a card of areas and goals; Yes, this feels right, or Let me lighten it to trim.",
  review: "Nothing new: Edit buttons go back to any step; the last button sets the felt scores, lays the stone and writes the report.",
  "felt-overall": "The felt-score slider: a draft until the screen before the reveal.",
  "felt-categories": "One area a page: the slider, with an optional line on why. Drafts until the screen before the reveal.",
  "felt-goals": "One area a page: a slider for each of its goals. Drafts until the screen before the reveal.",
  commit: "Nothing: going on sets every felt score for good, then the reveal plays.",
  reveal: "Nothing: the tracked scores appear beside the felt ones.",
  "send-off": "Nothing: shows the active time so far; Carry on now, or Stop here for now.",
  "day-two": "Nothing: reads, then Begin.",
  tasks: "For each open task: carry it forward or drop it, with a reason.",
  targets: "Only with goals rated 1 to 10: each one's growth since it was set, and keep its target or move it one up or down, with a reason for a change.",
  changes: "The plan editor: add, change or retire areas, goals and Signals, each with a reason.",
  close: "Nothing new: the button lays the stone and writes the report.",
};

/** The base of a step's name: "reflect:3" → "reflect", "area-goals:1" → "area-goals". */
const baseOf = (step: string) => step.split(":")[0]!;

export const enters = (step: string): string | undefined => ENTERS[baseOf(step)];

function stepName(step: string): string | undefined {
  const reflect = reflectIndex(step);
  if (reflect !== null) return `Reflection ${reflect + 1}`;
  const question = questionIndex(step);
  if (question !== null) return `Question ${question + 1}`;
  return STEP_NAMES[baseOf(step)];
}

/** The script section a step speaks from. */
function sectionOf(step: string): string {
  if (memoryIndex(step) !== null) return "memory";
  return step;
}

export function fillFor(kind: FlowKind): Record<string, string> {
  const year = Number(EXAMPLE.year);
  if (kind === "onboarding") return { name: EXAMPLE.name, year: EXAMPLE.year, "next-year": String(year + 1) };
  // As the meeting screen fills them: a quarter's "year" is its label.
  if (kind === "quarterly") return { name: EXAMPLE.name, quarter: EXAMPLE.quarter, "next-quarter": "Q2 2027", year: EXAMPLE.quarter, "next-year": "2027" };
  return { name: EXAMPLE.name, year: EXAMPLE.year, "next-year": String(year + 1), quarter: EXAMPLE.year, "next-quarter": `Q1 ${year + 1}` };
}

function onboardingSection(preview: Preview): FlowSection {
  const prompts = pick(PROMPTS.onboarding, preview);
  const script = parseScript(contentText(SCRIPT_PATHS.onboarding), fillFor("onboarding"));
  const steps = onboardingSteps(prompts.length, exampleSpots(prompts.length)).map((step): FlowStep => {
    const reflect = reflectIndex(step);
    // The first reflection carries the reflect script; the review ends with the reveal's.
    const lines =
      reflect === 0
        ? script.get("reflect")
        : reflect !== null
          ? []
          : step === "review"
            ? [...(script.get("review") ?? []), ...(script.get("review-felt") ?? []), ...(script.get("reveal") ?? [])]
            : script.get(sectionOf(step));
    return {
      kind: "onboarding",
      step,
      name: stepName(step) ?? step,
      day: halfOf(step),
      script: lines ?? [],
      questions: reflect === null ? [] : [prompts[reflect]!],
      pool: null,
      enters: enters(step) ?? "",
    };
  });
  return { kind: "onboarding", title: "The onboarding", steps };
}

function meetingSection(kind: MeetingKind, preview: Preview): FlowSection {
  const questionnaire = pick(PROMPTS[kind].questionnaire, preview);
  const pool = pick(PROMPTS[kind].pool, preview);
  const script = parseScript(contentText(SCRIPT_PATHS[kind]), fillFor(kind));
  const count = questionnaire.length + DRAW.count[kind];
  const steps = meetingSteps(kind, count, exampleSpots(count)).map((step): FlowStep => {
    const index = questionIndex(step);
    const drawn = index !== null && index >= questionnaire.length;
    return {
      kind,
      step,
      name: drawn ? `Question ${index + 1}, drawn at random` : stepName(step) ?? step,
      day: meetingDayOf(kind, step),
      script: index === 0 ? script.get("questions") ?? [] : index !== null ? [] : script.get(sectionOf(step)) ?? [],
      questions: index !== null && !drawn ? [questionnaire[index]!] : [],
      pool: drawn ? pool : null,
      enters: enters(step) ?? "",
    };
  });
  return { kind, title: kind === "quarterly" ? "The quarterly meeting" : "The yearly meeting", steps };
}

/** Every step of the onboarding and both meetings, in order, for one preview. */
export function flowMap(preview: Preview): FlowSection[] {
  return [onboardingSection(preview), meetingSection("quarterly", preview), meetingSection("yearly", preview)];
}

export const dayWords = (step: Pick<FlowStep, "day">) => (step.day === null ? "" : ["Before we begin", "First half", "Second half"][step.day]!);
const tagWords = (tags: readonly string[]) => (tags.length === 0 ? "for everyone" : tags.map((t) => `@${t}`).join(" "));
const question = (p: Prompt) =>
  [
    `${p.text} _(${p.bucket}, ${tagWords(p.tags)}${p.draw !== null ? `; its heading, with ${p.draw} fields drawn from the follow-ups` : ""})_`,
    ...p.followUps.map((f) => `  - + ${f.text}${f.tags.length > 0 ? ` _(${tagWords(f.tags)})_` : ""}`),
  ].join("\n");

/** The whole map as one Markdown document, for reading on paper. */
export function flowMarkdown(sections: readonly FlowSection[], previewLabel: string): string {
  const out = [
    "# Waystone: the meetings, step by step",
    "",
    `Questions shown: ${previewLabel}. Example values: ${EXAMPLE.name}, ${EXAMPLE.year}, ${EXAMPLE.quarter}.`,
    "",
  ];
  for (const section of sections) {
    out.push(`## ${section.title}`, "");
    section.steps.forEach((step, i) => {
      const day = dayWords(step);
      out.push(`### ${i + 1}. ${step.name}${day ? ` (${day})` : ""}`, "", `Step \`${step.step}\`. Enters: ${step.enters}`, "");
      for (const line of step.script) out.push(`> ${line}`, ">");
      if (step.script.length > 0) out.pop();
      if (step.script.length > 0) out.push("");
      for (const q of step.questions) out.push(`- ${question(q)}`);
      if (step.pool) {
        out.push(`Drawn from ${step.pool.length} questions:`, "");
        for (const q of step.pool) out.push(`- ${question(q)}`);
      }
      if (step.questions.length > 0 || step.pool) out.push("");
    });
  }
  return out.join("\n");
}
