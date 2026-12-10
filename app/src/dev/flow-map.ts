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
import onboardingScript from "../../../content/onboarding/script.txt?raw";
import onboardingPromptsText from "../../../content/onboarding/day-one-prompts.txt?raw";
import quarterlyPool from "../../../content/meetings/quarterly-pool.txt?raw";
import quarterlyQuestionnaire from "../../../content/meetings/quarterly-questionnaire.txt?raw";
import quarterlyScript from "../../../content/meetings/quarterly-script.txt?raw";
import yearlyPool from "../../../content/meetings/yearly-pool.txt?raw";
import yearlyQuestionnaire from "../../../content/meetings/yearly-questionnaire.txt?raw";
import yearlyScript from "../../../content/meetings/yearly-script.txt?raw";
import { parsePrompts, parseScript, type Prompt } from "../logic/content.ts";
import { DRAW } from "../logic/draw.ts";
import { forPreference, traditionName, type FaithPreference } from "../logic/faith.ts";
import { meetingDayOf, meetingSteps, questionIndex, type MeetingKind } from "../logic/meetings.ts";
import { dayOf, goalsIndex, onboardingSteps, reflectIndex } from "../logic/onboarding.ts";

export type FlowKind = "onboarding" | MeetingKind;

/** A preview: one person's faith preference, or every question with its tags. */
export type Preview = FaithPreference | "every";

export interface FlowStep {
  readonly kind: FlowKind;
  /** The step as the app records it ("reflect:0", "felt-overall"). */
  readonly step: string;
  readonly name: string;
  /** 1 or 2 for the two-day meetings; null for the quarterly one. */
  readonly day: 1 | 2 | null;
  /** The script's paragraphs shown at this step, placeholders filled. */
  readonly script: readonly string[];
  /** The questions this step asks. */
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

const PROMPTS = {
  onboarding: parsePrompts(onboardingPromptsText),
  quarterly: { questionnaire: parsePrompts(quarterlyQuestionnaire), pool: parsePrompts(quarterlyPool) },
  yearly: { questionnaire: parsePrompts(yearlyQuestionnaire), pool: parsePrompts(yearlyPool) },
};
const SCRIPTS: Readonly<Record<FlowKind, string>> = { onboarding: onboardingScript, quarterly: quarterlyScript, yearly: yearlyScript };

const pick = (prompts: readonly Prompt[], preview: Preview) => (preview === "every" ? [...prompts] : forPreference(prompts, preview));

/** The previews worth offering: the three answers, and each tradition the content has questions for. */
export function previews(traditions: readonly string[]): { readonly label: string; readonly preview: Preview }[] {
  return [
    { label: "Leave it out", preview: { faith: "none", tradition: null } },
    { label: "Spiritual, not religious", preview: { faith: "spiritual", tradition: null } },
    { label: "Include faith and God, kept general", preview: { faith: "faith", tradition: null } },
    ...traditions.map((t) => ({ label: `Include faith and God, ${traditionName(t)}`, preview: { faith: "faith", tradition: t } as Preview })),
    { label: "Every question, with its tags", preview: "every" },
  ];
}

const NAMES: Readonly<Record<string, string>> = {
  profile: "Who you are",
  opening: "Opening",
  memories: "Memories",
  felt: "How the year felt",
  "send-off": "Send-off",
  "day-two": "Day two begins",
  categories: "Areas",
  "category-felt": "How each area felt",
  levels: "Levels",
  vision: "The 30-year vision",
  "ten-year": "The 10-year mark",
  "five-year": "The 5-year mark",
  "stepping-stones": "Stepping stones",
  goals: "Goals and Signals",
  focus: "The quarter's focus",
  load: "Load check",
  review: "Review, and lay the stone",
  "felt-overall": "Felt score, overall",
  "felt-categories": "Felt scores, by area",
  "felt-goals": "Felt scores, by goal",
  reveal: "The reveal",
  tasks: "Open tasks",
  changes: "Changes",
  close: "Close, and lay the stone",
};

const ENTERS: Readonly<Record<string, string>> = {
  profile: "A form: name (text), birthday (a date) and the faith preference (one of three; with faith, a tradition).",
  opening: "Nothing: reads, then Begin.",
  reflect: "Free text, saved as it is typed.",
  question: "Free text, saved as it is typed.",
  memories: "A list of one-line Memories: add, edit, remove.",
  felt: "A score from 0 to 100, locked once entered.",
  "send-off": "Nothing: shows how long day one took.",
  "day-two": "Nothing: reads, then Begin.",
  categories: "Areas: picked from suggestions or named; two can be merged.",
  "category-felt": "A score from 0 to 100 for each area, with an optional line on why; each locks once entered.",
  levels: "Core, Important or Light for each area.",
  vision: "Free text: one statement.",
  "ten-year": "Free text: one statement.",
  "five-year": "Free text: one statement.",
  "stepping-stones": "A list of short lines, in order: add, edit, retire.",
  goals: "Area by area: goals through the guided form (name, tracking style, priority) or none, then one-off tasks; then Signals.",
  focus: "One area to focus on this quarter, or none.",
  load: "Nothing, unless the plan is heavy: then goals or tasks can be trimmed.",
  review: "Nothing new: Edit links go back to any step; the last button lays the stone and writes the report.",
  "felt-overall": "A score from 0 to 100, locked once entered.",
  "felt-categories": "A score from 0 to 100 for each area, with an optional line on why; each locks once entered.",
  "felt-goals": "A score from 0 to 100 for each goal, with an optional line on why; each locks once entered.",
  reveal: "Nothing: the tracked scores appear beside the felt ones.",
  tasks: "For each open task: carry it forward or drop it, with a reason.",
  changes: "The plan editor: add, change or retire areas, goals and Signals, each with a reason.",
  close: "Nothing new: the button lays the stone and writes the report.",
};

/** The base of a step's name: "reflect:3" → "reflect", "goals:1" → "goals". */
const baseOf = (step: string) => step.split(":")[0]!;

export const enters = (step: string): string | undefined => ENTERS[baseOf(step)];

function stepName(step: string): string | undefined {
  const reflect = reflectIndex(step);
  if (reflect !== null) return `Reflection ${reflect + 1}`;
  const question = questionIndex(step);
  if (question !== null) return `Question ${question + 1}`;
  if (goalsIndex(step) !== null) return NAMES.goals;
  return NAMES[step];
}

function fillFor(kind: FlowKind): Record<string, string> {
  const year = Number(EXAMPLE.year);
  if (kind === "onboarding") return { name: EXAMPLE.name, year: EXAMPLE.year, "next-year": String(year + 1) };
  // As the meeting screen fills them: a quarter's "year" is its label.
  if (kind === "quarterly") return { name: EXAMPLE.name, quarter: EXAMPLE.quarter, "next-quarter": "Q2 2027", year: EXAMPLE.quarter, "next-year": "2027" };
  return { name: EXAMPLE.name, year: EXAMPLE.year, "next-year": String(year + 1), quarter: EXAMPLE.year, "next-quarter": `Q1 ${year + 1}` };
}

function onboardingSection(preview: Preview): FlowSection {
  const prompts = pick(PROMPTS.onboarding, preview);
  const script = parseScript(SCRIPTS.onboarding, fillFor("onboarding"));
  const steps = onboardingSteps(prompts.length).map((step): FlowStep => {
    const reflect = reflectIndex(step);
    // The first reflection carries the reflect script; the review ends with the reveal's.
    const lines = reflect === 0 ? script.get("reflect") : reflect !== null ? [] : step === "review" ? [...(script.get("review") ?? []), ...(script.get("reveal") ?? [])] : script.get(step);
    return {
      kind: "onboarding",
      step,
      name: stepName(step) ?? step,
      day: dayOf(step),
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
  const script = parseScript(SCRIPTS[kind], fillFor(kind));
  const steps = meetingSteps(kind, questionnaire.length + DRAW.count[kind]).map((step): FlowStep => {
    const index = questionIndex(step);
    const drawn = index !== null && index >= questionnaire.length;
    return {
      kind,
      step,
      name: drawn ? `Question ${index + 1}, drawn at random` : stepName(step) ?? step,
      day: meetingDayOf(kind, step),
      script: index === 0 ? script.get("questions") ?? [] : index !== null ? [] : script.get(step) ?? [],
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

const dayWords = (step: FlowStep) => (step.day === null ? "" : step.day === 1 ? "Day one" : "Day two");
const tagWords = (tags: readonly string[]) => (tags.length === 0 ? "for everyone" : tags.map((t) => `@${t}`).join(" "));
const question = (p: Prompt) => `${p.text} _(${p.bucket}, ${tagWords(p.tags)})_`;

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
