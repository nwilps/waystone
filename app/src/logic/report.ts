/**
 * A meeting's report (ADR-0002, ADR-0013, ADR-0032): one Markdown "stone",
 * written once at the end of each meeting. Yearly meetings lay this year's
 * stone, a large one; quarterly meetings a small one (ADR-0016).
 *
 * The layout is the master sample's (ADR-0032), every section parted by a
 * --- line: the header (type, date, age, duration), the Overall Score, the
 * trajectory in time order with each set of stepping stones under the mark
 * it leads to, one table per area with its goals and their Gap and
 * Suggestions, the reflection in the user's own words, the memories, the
 * changes (during the period, then in this meeting), the plan going forward,
 * and last the full record (`full-record.ts`), the dense data kept for a
 * later import. Above the full record, never the birth date: only the age.
 *
 * Pure: `buildReport` takes plain data and returns text.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { Category, Goal, Signal, Task, TrajectoryItem } from "../data/types.ts";
import { copyFrom } from "./copy.ts";
import { longDate, shortDayMonth } from "./dates-format.ts";
import { buildRecord, type RecordInput } from "./full-record.ts";
import { areaSuggestions, gapText, goalSuggestions, type SuggestionSignals } from "./report-suggestions.ts";
import { aboutDuration } from "./time.ts";
import { describeConfig } from "./styles.ts";

const t = copyFrom("interface/meetings.txt");

export interface ScorePair {
  readonly felt: number | null;
  /** Null at the first meeting, or when nothing was logged. */
  readonly tracked: number | null;
}

export interface ReportGoal extends ScorePair, SuggestionSignals {
  readonly name: string;
}

export interface ReportArea extends ScorePair {
  readonly name: string;
  /** The line on why, given with the felt score. */
  readonly note: string | null;
  readonly goals: readonly ReportGoal[];
  /** No goals and no tasks in the period: watched, not tracked (ADR-0020). */
  readonly watched?: boolean;
}

export interface PlanArea {
  readonly name: string;
  readonly level: string;
  readonly goals: readonly {
    readonly name: string;
    readonly target: string;
    readonly priority: string;
    readonly elevated: boolean;
    /** A 1–10 goal's growth from where it started (ADR-0028), if it has a starting rating. */
    readonly growth?: string | null;
  }[];
  readonly tasks: readonly { readonly title: string; readonly dueOn: Day | null; readonly carried: boolean; readonly addedOn: Day | null }[];
}

/** The whole-life trajectory (ADR-0025). Area marks are no longer part of the design (ADR-0032). */
export interface ReportTrajectory {
  readonly vision: string | null;
  readonly tenYear: string | null;
  readonly fiveYear: string | null;
  /** The stepping stones from now to five years, nearest first. */
  readonly stones: readonly string[];
  /** The stepping stones from five to ten years. */
  readonly farStones: readonly string[];
}

export interface ReportInput {
  readonly kind: "quarterly" | "yearly";
  /** The onboarding: the first yearly meeting, with felt scores only. */
  readonly first: boolean;
  /** "Q1 2027" or "2026". */
  readonly label: string;
  /** The day the meeting finished. */
  readonly date: Day;
  readonly age: number | null;
  readonly minutes: number | null;
  readonly scores: { readonly overall: ScorePair; readonly areas: readonly ReportArea[] };
  readonly trajectory: ReportTrajectory;
  readonly answers: readonly { readonly prompt: string; readonly answer: string }[];
  /** Each with the year it belongs to (ADR-0024), in the order they were kept. */
  readonly memories: readonly ReportMemory[];
  readonly changes: readonly ReportChange[];
  readonly plan: {
    /** "Q2 2027" or "2027". */
    readonly label: string;
    readonly focus: string | null;
    readonly areas: readonly PlanArea[];
  };
  /** The full record's data; null leaves it out (as the meeting's last slide does). */
  readonly record: RecordInput | null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Wednesday, March 24th 2027": the long date the interface uses too. */
export const reportDay = (day: Day): string => longDate(day);

/** "12 Feb". */
export function shortDay(day: Day): string {
  return `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]!.slice(0, 3)}`;
}

export function reportFileName(input: Pick<ReportInput, "kind" | "label" | "date">): string {
  const fill = { date: input.date, label: input.label };
  return `${input.kind === "yearly" ? t("report.file-yearly", fill) : t("report.file-quarterly", fill)}.md`;
}

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
const num = (n: number | null) => (n === null ? "–" : String(Math.round(n)));
const bold = (text: string) => (text === "" ? "" : `**${text}**`);
const oneLine = (text: string) => text.trim().replace(/\s*\n\s*/g, " ");

function overallSection(input: ReportInput): string[] {
  const { overall } = input.scores;
  const felt = t("report.col-felt");
  const out = [`## ${t("report.overall-score")}`, ""];
  const name = bold(t("report.overall"));
  if (input.first) return [...out, t("report.felt-only"), "", `| | ${felt} |`, "|---|---:|", `| ${name} | ${bold(num(overall.felt))} |`];
  return [
    ...out,
    t("report.felt-first"),
    "",
    `| | ${felt} | ${t("report.col-tracked")} | ${t("report.col-gap")} |`,
    "|---|---:|---:|---:|",
    `| ${name} | ${bold(num(overall.felt))} | ${bold(num(overall.tracked))} | ${bold(gapText(overall.felt, overall.tracked))} |`,
  ];
}

/** A mark: its bold label, then its words in italics and quotes on the next line (a hard break). */
function mark(label: string, text: string | null): string[] {
  return [`**${label}**  `, text ? `*"${oneLine(text)}"*` : `*${t("report.still-to-come")}*`, ""];
}

/** A set of stepping stones, as a quote block of italic bullets. */
function stones(label: string, list: readonly string[]): string[] {
  if (list.length === 0) return [];
  return [`> **${label}**`, ">", ...list.map((s) => `> - *${oneLine(s)}*`), ""];
}

function trajectorySection(input: ReportInput): string[] {
  const tr = input.trajectory;
  return [
    `## ${t("report.trajectory")}`,
    "",
    ...mark(t("report.five-year"), tr.fiveYear),
    ...stones(t("report.stones-near"), tr.stones),
    ...mark(t("report.ten-year"), tr.tenYear),
    ...stones(t("report.stones-far"), tr.farStones),
    ...mark(t("report.vision"), tr.vision),
  ];
}

function areasSection(input: ReportInput): string[] {
  const felt = t("report.col-felt");
  const out = [`## ${t("report.areas-goals")}`, ""];
  if (input.scores.areas.length === 0) return [...out, t("report.no-areas")];
  for (const a of input.scores.areas) {
    out.push(`### ${a.name}`, "");
    if (input.first) out.push(`| | ${felt} |`, "|---|---:|", `| ${bold(cell(a.name))} | ${bold(num(a.felt))} |`);
    else {
      out.push(`| | ${felt} | ${t("report.col-tracked")} | ${t("report.col-gap")} | ${t("report.col-suggestions")} |`, "|---|---:|---:|---:|---|");
      // With one goal, its row alone carries the suggestion.
      const areaWords = a.goals.length === 1 || a.watched ? [] : areaSuggestions(a);
      out.push(`| ${bold(cell(a.name))} | ${bold(num(a.felt))} | ${bold(num(a.tracked))} | ${bold(gapText(a.felt, a.tracked))} | ${cell(areaWords.join(" "))} |`);
      for (const g of a.goals) out.push(`| ${cell(g.name)} | ${num(g.felt)} | ${num(g.tracked)} | ${gapText(g.felt, g.tracked)} | ${cell(goalSuggestions(g).join(" "))} |`);
    }
    if (a.note) out.push("", `*${t("report.felt-note", { note: oneLine(a.note) })}*`);
    out.push("");
  }
  return out;
}

/** An answer in a quote block, in italics and quotes: each paragraph in italics, the quotes only at the very start and end. */
function quoted(answer: string): string[] {
  const paragraphs = answer.trim().split(/\n\s*\n/).map(oneLine);
  return paragraphs.flatMap((p, i) => [...(i > 0 ? [">"] : []), `> *${i === 0 ? '"' : ""}${p}${i === paragraphs.length - 1 ? '"' : ""}*`]);
}

function reflectionSection(input: ReportInput): string[] {
  const answered = input.answers.filter((a) => a.answer.trim() !== "");
  const out = [`## ${t("report.reflection")}`, ""];
  if (answered.length === 0) return [...out, t("report.nothing-written")];
  return [...out, ...answered.flatMap((a) => [`**${oneLine(a.prompt)}**`, "", ...quoted(a.answer), ""])];
}

function memoriesSection(input: ReportInput): string[] {
  const out = [`## ${t("report.memories")}`, ""];
  if (input.memories.length === 0) return [...out, t("report.no-memories")];
  return [...out, ...memoriesByYear(input.memories).flatMap((g) => [`**${t("report.memories-year", { year: g.year })}**`, "", ...g.texts.flatMap((m) => [`> ${oneLine(m)}`, ""])])];
}

/** Each kind of change's title, "Goal Added - Feb. 10th:". */
const CHANGE_TITLES: Readonly<Record<ChangeKind, (on: string) => string>> = {
  "area-added": (on) => t("report.change-area-added", { on }),
  "area-changed": (on) => t("report.change-area-changed", { on }),
  "area-retired": (on) => t("report.change-area-retired", { on }),
  "goal-added": (on) => t("report.change-goal-added", { on }),
  "goal-changed": (on) => t("report.change-goal-changed", { on }),
  "goal-stopped": (on) => t("report.change-goal-stopped", { on }),
  "signal-added": (on) => t("report.change-signal-added", { on }),
  "signal-changed": (on) => t("report.change-signal-changed", { on }),
  "signal-stopped": (on) => t("report.change-signal-stopped", { on }),
  "task-carried": (on) => t("report.change-task-carried", { on }),
  "task-dropped": (on) => t("report.change-task-dropped", { on }),
  "stone-added": (on) => t("report.change-stone-added", { on }),
  "stone-changed": (on) => t("report.change-stone-changed", { on }),
  "stone-aside": (on) => t("report.change-stone-aside", { on }),
  "vision-written": (on) => t("report.change-vision-written", { on }),
  "vision-changed": (on) => t("report.change-vision-changed", { on }),
  "ten-year-written": (on) => t("report.change-ten-year-written", { on }),
  "ten-year-changed": (on) => t("report.change-ten-year-changed", { on }),
  "five-year-written": (on) => t("report.change-five-year-written", { on }),
  "five-year-changed": (on) => t("report.change-five-year-changed", { on }),
};

/** Each detail's label, "Cadence:". */
const DETAIL_WORDS: Readonly<Record<DetailLabel, () => string>> = {
  cadence: () => t("report.detail-cadence"),
  level: () => t("report.detail-level"),
  tasks: () => t("report.detail-tasks"),
  priority: () => t("report.detail-priority"),
  name: () => t("report.detail-name"),
  area: () => t("report.detail-area"),
  elevated: () => t("report.detail-elevated"),
  to: () => t("report.detail-to"),
  stage: () => t("report.detail-stage"),
};

/** One change, as its own quote block: the bold title and name, then its details and reason as bullets. */
export function changeBlock(change: ReportChange): string[] {
  const title = CHANGE_TITLES[change.kind](shortDayMonth(change.on));
  const name = change.quoted ? `*"${oneLine(change.name)}"*` : oneLine(change.name);
  const bullets = [
    ...change.details.map((d) => `> - **${DETAIL_WORDS[d.label]()}** ${d.before === null ? d.after : `${d.before} → ${d.after}`}`),
    ...(change.reason ? [`> - *"${oneLine(change.reason)}"*`] : []),
  ];
  return [`> **${title}** ${name}${change.area ? ` (${change.area})` : ""}`, ...(bullets.length > 0 ? [">", ...bullets] : []), ""];
}

function changesSection(input: ReportInput): string[] {
  const out = [`## ${t("report.changes")}`, ""];
  if (input.first) return [...out, t("report.first-changes")];
  if (input.changes.length === 0) return [...out, t("report.no-changes")];
  const during = input.changes.filter((c) => !c.inMeeting);
  const inMeeting = input.changes.filter((c) => c.inMeeting);
  if (during.length > 0) out.push(`### ${input.kind === "yearly" ? t("report.during-year") : t("report.during-quarter")}`, "", ...during.flatMap(changeBlock));
  if (inMeeting.length > 0) out.push(`### ${t("report.in-meeting")}`, "", ...inMeeting.flatMap(changeBlock));
  return out;
}

function planSection(input: ReportInput): string[] {
  const { plan } = input;
  const out = [`## ${t("report.plan")}`, "", `### ${plan.label}`, ""];
  out.push(plan.focus ? t("report.focus", { focus: `**${plan.focus}**` }) : t("report.no-focus"), "");
  for (const area of plan.areas) {
    out.push(`**${area.name}** (${area.level})`, "");
    if (area.goals.length === 0 && area.tasks.length === 0) out.push(`- ${t("report.watching")}`);
    for (const g of area.goals) out.push(`- ${t("report.goal", { name: g.name, target: g.target, priority: g.priority.toLowerCase() })}${g.elevated ? t("report.elevated") : ""}${g.growth ? `. ${g.growth}` : ""}`);
    for (const task of area.tasks) {
      const notes = [
        task.dueOn ? t("report.due", { date: shortDay(task.dueOn) }) : null,
        task.carried ? t("report.carried") : null,
        task.addedOn ? t("report.added", { date: shortDay(task.addedOn) }) : null,
      ].filter(Boolean);
      out.push(`- [ ] ${task.title}${notes.length > 0 ? ` (${notes.join(", ")})` : ""}`);
    }
    out.push("");
  }
  return out;
}

export interface ReportMemory {
  readonly text: string;
  readonly year: number;
}

/**
 * Memories grouped under their years (ADR-0024), newest year first as in the
 * pool; within a year, in the order they were kept. A meeting's memories
 * usually share the year it looked back on, so most reports have one group.
 */
export function memoriesByYear(memories: readonly ReportMemory[]): { readonly year: number; readonly texts: readonly string[] }[] {
  const years = [...new Set(memories.map((m) => m.year))].sort((a, b) => b - a);
  return years.map((year) => ({ year, texts: memories.filter((m) => m.year === year).map((m) => m.text) }));
}

const tidy = (lines: readonly string[]) => lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

/**
 * The report in its two parts: everything a person reads, and the full
 * record below it (empty when `input.record` is null). The meeting's last
 * slide shows the first part alone; the file holds both.
 */
export function buildReportParts(input: ReportInput): { body: string; record: string } {
  const title = `# ${input.kind === "yearly" ? t("report.title-yearly", { label: input.label }) : t("report.title-quarterly", { label: input.label })}`;
  const header = [
    input.kind === "yearly" ? (input.first ? t("report.kind-first") : t("report.kind-yearly")) : t("report.kind-quarterly"),
    reportDay(input.date),
    input.age === null ? null : t("report.age", { age: input.age }),
    input.minutes === null ? null : t("report.took", { duration: aboutDuration(input.minutes) }),
  ].filter(Boolean);
  const sections = [
    [title, "", `*${header.join(" · ")}*`],
    overallSection(input),
    trajectorySection(input),
    areasSection(input),
    reflectionSection(input),
    memoriesSection(input),
    changesSection(input),
    planSection(input),
  ];
  const body = `${sections.map(tidy).join("\n\n---\n\n")}\n`;
  const record = input.record ? `\n---\n\n## ${t("report.full-record")}\n\n\`\`\`text\n${buildRecord(input.record)}\n\`\`\`\n` : "";
  return { body, record };
}

/** The report as its file holds it: everything a person reads, then the full record. */
export function buildReport(input: ReportInput): string {
  const { body, record } = buildReportParts(input);
  return body + record;
}

// ---------------------------------------------------------------- changes

export interface ChangeSources {
  readonly categories: readonly Category[];
  readonly goals: readonly Goal[];
  readonly signals: readonly Signal[];
  readonly tasks: readonly Task[];
  readonly trajectory: readonly TrajectoryItem[];
}

/** Each kind has its title in `[report.change-<kind>]`. */
export type ChangeKind =
  | "area-added" | "area-changed" | "area-retired"
  | "goal-added" | "goal-changed" | "goal-stopped"
  | "signal-added" | "signal-changed" | "signal-stopped"
  | "task-carried" | "task-dropped"
  | "stone-added" | "stone-changed" | "stone-aside"
  | "vision-written" | "vision-changed" | "ten-year-written" | "ten-year-changed" | "five-year-written" | "five-year-changed";

/** Each label has its words in `[report.detail-<label>]`. */
export type DetailLabel = "cadence" | "level" | "tasks" | "priority" | "name" | "area" | "elevated" | "to" | "stage";

export interface ReportChange {
  /** When it was recorded, to sort by. */
  readonly at: string;
  /** The day it took effect. */
  readonly on: Day;
  readonly kind: ChangeKind;
  /** What changed: an area, goal, Signal or task's name, or a stone or mark's words. */
  readonly name: string;
  /** A trajectory's words are written in italics and quotes. */
  readonly quoted?: boolean;
  /** The area a goal or task belongs to. */
  readonly area: string | null;
  readonly details: readonly { readonly label: DetailLabel; readonly before: string | null; readonly after: string }[];
  readonly reason: string | null;
  /** Recorded during this meeting, rather than during the period before it. */
  readonly inMeeting: boolean;
}

/** The local day of a moment. */
function dayOf(at: string): Day {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Every change recorded after `since` (the last meeting's end) up to `until`,
 * oldest first (ADR-0005), each with its details and reason. Those recorded
 * from `meetingStart` on were made in this meeting. Area marks are left out:
 * they are no longer part of the design (ADR-0032).
 */
export function describeChanges(sources: ChangeSources, since: string, until: string, meetingStart = until): ReportChange[] {
  const inWindow = (at: string) => at > since && at <= until;
  const out: ReportChange[] = [];
  type Detail = ReportChange["details"][number];
  const say = (at: string, on: Day, kind: ChangeKind, name: string, area: string | null, details: readonly Detail[], reason: string | null | undefined, quoted = false) =>
    out.push({ at, on, kind, name, quoted, area, details, reason: reason?.trim() ? reason.trim() : null, inMeeting: at >= meetingStart });
  const byRecorded = <V extends { recordedAt: string; id: string }>(versions: readonly V[]) =>
    [...versions].sort((a, b) => (a.recordedAt === b.recordedAt ? (a.id < b.id ? -1 : 1) : a.recordedAt < b.recordedAt ? -1 : 1));
  const areaName = (id: string) => {
    const c = sources.categories.find((x) => x.id === id);
    return c ? byRecorded(c.versions).at(-1)!.name : t("report.another-area");
  };
  const changed = (label: DetailLabel, before: string, after: string): Detail[] => (before === after ? [] : [{ label, before, after }]);
  const yesNo = (on: boolean) => (on ? t("report.yes") : t("report.no"));

  for (const c of sources.categories) {
    const versions = byRecorded(c.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      if (!before) return say(v.recordedAt, v.effectiveOn, "area-added", v.name, null, [{ label: "level", before: null, after: v.level }], v.reason);
      if (v.retired && !before.retired) return say(v.recordedAt, v.effectiveOn, "area-retired", before.name, null, [], v.reason);
      const details = [
        ...changed("name", before.name, v.name),
        ...changed("level", before.level, v.level),
        ...changed("tasks", before.tasksPriority.toLowerCase(), v.tasksPriority.toLowerCase()),
      ];
      if (details.length > 0) say(v.recordedAt, v.effectiveOn, "area-changed", v.name, null, details, v.reason);
    });
  }
  for (const g of sources.goals) {
    const versions = byRecorded(g.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      const area = areaName(v.categoryId);
      if (!before) return say(v.recordedAt, v.effectiveOn, "goal-added", v.name, area, [{ label: "cadence", before: null, after: describeConfig(v.config) }], v.reason);
      if (v.retired && !before.retired) return say(v.recordedAt, v.effectiveOn, "goal-stopped", before.name, areaName(before.categoryId), [], v.reason);
      const details = [
        ...changed("name", before.name, v.name),
        ...changed("cadence", describeConfig(before.config), describeConfig(v.config)),
        ...changed("priority", before.priority.toLowerCase(), v.priority.toLowerCase()),
        ...changed("elevated", yesNo(!!before.elevated), yesNo(!!v.elevated)),
        ...changed("area", areaName(before.categoryId), area),
      ];
      if (details.length > 0) say(v.recordedAt, v.effectiveOn, "goal-changed", v.name, area, details, v.reason);
    });
  }
  for (const s of sources.signals) {
    const versions = byRecorded(s.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      if (!before) say(v.recordedAt, v.effectiveOn, "signal-added", v.name, null, [], v.reason);
      else if (v.retired && !before.retired) say(v.recordedAt, v.effectiveOn, "signal-stopped", before.name, null, [], v.reason);
      else if (v.name !== before.name) say(v.recordedAt, v.effectiveOn, "signal-changed", v.name, null, changed("name", before.name, v.name), v.reason);
    });
  }
  for (const task of sources.tasks) {
    const versions = byRecorded(task.versions);
    versions.forEach((v, i) => {
      const before = versions[i - 1];
      if (!before || !inWindow(v.recordedAt)) return;
      const area = areaName(v.categoryId);
      if (v.status === "dropped" && before.status !== "dropped") say(v.recordedAt, dayOf(v.recordedAt), "task-dropped", v.title, area, [], v.reason);
      else if (v.status === "open" && v.quarter !== before.quarter)
        say(v.recordedAt, dayOf(v.recordedAt), "task-carried", v.title, area, [{ label: "to", before: null, after: `${v.quarter.slice(5)} ${v.quarter.slice(0, 4)}` }], v.reason);
    });
  }
  for (const item of sources.trajectory) {
    if (item.categoryId) continue;
    const versions = byRecorded(item.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      if (item.kind === "stepping-stone") {
        const stage = item.stage === "far" ? t("report.stage-far") : t("report.stage-near");
        if (!before) say(v.recordedAt, v.effectiveOn, "stone-added", v.text, null, [{ label: "stage", before: null, after: stage }], v.reason);
        else if (v.retired && !before.retired) say(v.recordedAt, v.effectiveOn, "stone-aside", before.text, null, [], v.reason);
        else if (v.text !== before.text) say(v.recordedAt, v.effectiveOn, "stone-changed", v.text, null, [], v.reason);
        return;
      }
      if (!before || v.text !== before.text) say(v.recordedAt, v.effectiveOn, `${item.kind}-${before ? "changed" : "written"}`, v.text, null, [], v.reason, true);
    });
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
