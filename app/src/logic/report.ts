/**
 * A meeting's report (ADR-0002, ADR-0013): one Markdown "stone", written once
 * at the end of each meeting. Yearly meetings lay this year's stone, a large
 * one; quarterly meetings a small one (ADR-0016).
 *
 * It reads top to bottom like a record of the meeting: the header (type,
 * date, age, duration), felt beside tracked scores with the gaps called out
 * (felt only at the first meeting), the reflection in the user's own words
 * (each follow-up beside its question), Memories under their years, the changes with their reasons, and the plan going forward. No
 * raw daily data, and never the birth date: only the age.
 *
 * Pure: `buildReport` takes plain data and returns text.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { Category, Goal, Signal, Task, TrajectoryItem } from "../data/types.ts";
import { copyFrom } from "./copy.ts";
import { aboutDuration } from "./time.ts";
import { allWatchedWords, gapWords, overflowWords, watchedWords } from "./reveal.ts";
import { describeConfig } from "./styles.ts";

const t = copyFrom("interface/meetings.txt");

export interface ScorePair {
  readonly felt: number | null;
  /** Null at the first meeting, or when nothing was logged. */
  readonly tracked: number | null;
}

export interface ReportArea extends ScorePair {
  readonly name: string;
  /** The line on why, given with the felt score. */
  readonly note: string | null;
  readonly goals: readonly (ScorePair & { readonly name: string; readonly overflow: number | null })[];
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
  readonly answers: readonly { readonly prompt: string; readonly answer: string }[];
  /** Each with the year it belongs to (ADR-0024), in the order they were kept. */
  readonly memories: readonly ReportMemory[];
  readonly changes: readonly string[];
  readonly plan: {
    /** "Q2 2027" or "2027". */
    readonly label: string;
    readonly focus: string | null;
    readonly areas: readonly PlanArea[];
    readonly trajectory: {
      readonly vision: string | null;
      readonly tenYear: string | null;
      readonly fiveYear: string | null;
      /** The stepping stones from now to five years, nearest first. */
      readonly stones: readonly string[];
      /** The stepping stones from five to ten years (ADR-0025). */
      readonly farStones?: readonly string[];
      /** Each area's own lines under the whole-life ones (ADR-0025), where it has any. */
      readonly areas?: readonly { readonly name: string; readonly vision: string | null; readonly tenYear: string | null; readonly fiveYear: string | null }[];
    };
  };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "Wednesday 24 March 2027". */
export function reportDay(day: Day): string {
  const date = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAYS[(date.getUTCDay() + 6) % 7]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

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

function scoresSection(input: ReportInput): string[] {
  const { overall, areas } = input.scores;
  const felt = t("report.col-felt");
  const tracked = t("report.col-tracked");
  const gap = t("report.col-gap");
  const out = [`## ${t("report.scores")}`, ""];
  if (input.first) {
    out.push(t("report.felt-only"), "");
    out.push(`| | ${felt} | ${t("report.col-why")} |`, "|---|---:|---|", `| **${t("report.overall")}** | ${num(overall.felt)} | |`);
    for (const a of areas) out.push(`| ${cell(a.name)} | ${num(a.felt)} | ${cell(a.note ?? "")} |`);
    return [...out, ""];
  }
  const row = (name: string, p: ScorePair & { readonly watched?: boolean }, extra = "") =>
    `| ${name} | ${num(p.felt)} | ${num(p.tracked)} | ${cell(p.watched ? watchedWords() : gapWords(p.felt, p.tracked === null ? null : Math.round(p.tracked)))}${extra} |`;
  out.push(t("report.felt-first"), "");
  const allWatched = areas.length > 0 && areas.every((a) => a.watched);
  const overallName = `**${t("report.overall")}**`;
  out.push(`| | ${felt} | ${tracked} | ${gap} |`, "|---|---:|---:|---|", allWatched ? `| ${overallName} | ${num(overall.felt)} | ${num(overall.tracked)} | ${allWatchedWords()} |` : row(overallName, overall));
  if (areas.length > 0) {
    out.push("", `### ${t("report.by-area")}`, "", `| ${t("report.col-area")} | ${felt} | ${tracked} | ${gap} |`, "|---|---:|---:|---|");
    for (const a of areas) out.push(row(cell(a.name), a));
    const notes = areas.filter((a) => a.note);
    if (notes.length > 0) out.push("", ...notes.map((a) => `- ${t("report.area-note", { name: a.name, note: a.note! })}`));
  }
  const withGoals = areas.filter((a) => a.goals.length > 0);
  if (withGoals.length > 0) {
    out.push("", `### ${t("report.by-goal")}`, "");
    for (const a of withGoals) {
      out.push(`**${a.name}**`, "", `| ${t("report.col-goal")} | ${felt} | ${tracked} | ${gap} |`, "|---|---:|---:|---|");
      for (const g of a.goals) out.push(row(cell(g.name), g, g.overflow !== null ? ` ${overflowWords(g.overflow)}` : ""));
      out.push("");
    }
    out.pop();
  }
  return [...out, ""];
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
  const tr = plan.trajectory;
  const areaLines = (key: "vision" | "tenYear" | "fiveYear") =>
    (tr.areas ?? []).flatMap((a) => (a[key] ? [`  - ${a.name}: ${a[key]}`] : []));
  const toCome = t("report.still-to-come");
  out.push(`### ${t("report.trajectory")}`, "");
  out.push(`- **${t("report.vision")}** ${tr.vision ?? toCome}`, ...areaLines("vision"));
  out.push(`- **${t("report.ten-year")}** ${tr.tenYear ?? toCome}`, ...areaLines("tenYear"));
  if ((tr.farStones ?? []).length > 0) out.push(`- **${t("report.stones-far")}**`, ...tr.farStones!.map((s) => `  - ${s}`));
  out.push(`- **${t("report.five-year")}** ${tr.fiveYear ?? toCome}`, ...areaLines("fiveYear"));
  if (tr.stones.length > 0) out.push(`- **${tr.farStones === undefined ? t("report.stones") : t("report.stones-near")}**`, ...tr.stones.map((s) => `  - ${s}`));
  return [...out, ""];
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

export function buildReport(input: ReportInput): string {
  const title = `# ${input.kind === "yearly" ? t("report.title-yearly", { label: input.label }) : t("report.title-quarterly", { label: input.label })}`;
  const header = [
    input.kind === "yearly" ? (input.first ? t("report.kind-first") : t("report.kind-yearly")) : t("report.kind-quarterly"),
    reportDay(input.date),
    input.age === null ? null : t("report.age", { age: input.age }),
    input.minutes === null ? null : t("report.took", { duration: aboutDuration(input.minutes) }),
  ].filter(Boolean);
  const answered = input.answers.filter((a) => a.answer.trim() !== "");
  const lines = [
    title,
    "",
    `*${header.join(" · ")}*`,
    "",
    ...scoresSection(input),
    `## ${t("report.reflection")}`,
    "",
    ...(answered.length === 0 ? [t("report.nothing-written"), ""] : answered.flatMap((a) => [`**${a.prompt}**`, "", a.answer.trim(), ""])),
    `## ${t("report.memories")}`,
    "",
    ...(input.memories.length === 0
      ? [t("report.no-memories")]
      : memoriesByYear(input.memories).flatMap((g) => [`**${t("report.memories-year", { year: g.year })}**`, "", ...g.texts.map((m) => `- ${m}`), ""])),
    "",
    `## ${t("report.changes")}`,
    "",
    ...(input.first
      ? [t("report.first-changes")]
      : input.changes.length === 0
        ? [t("report.no-changes")]
        : input.changes.map((c) => `- ${c}`)),
    "",
    ...planSection(input),
  ];
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

// ---------------------------------------------------------------- changes

export interface ChangeSources {
  readonly categories: readonly Category[];
  readonly goals: readonly Goal[];
  readonly signals: readonly Signal[];
  readonly tasks: readonly Task[];
  readonly trajectory: readonly TrajectoryItem[];
}

const trajectoryWords = (kind: "vision" | "ten-year" | "five-year") =>
  kind === "vision" ? t("report.your-vision") : kind === "ten-year" ? t("report.your-ten-year") : t("report.your-five-year");

/**
 * Every change recorded after `since` (the last meeting's end) up to `until`,
 * in words, oldest first (ADR-0005): "Reading changed 12 Feb from 3 times a
 * week to 4 times a week: new job".
 */
export function describeChanges(sources: ChangeSources, since: string, until: string): string[] {
  const inWindow = (at: string) => at > since && at <= until;
  const out: { at: string; text: string }[] = [];
  const say = (at: string, text: string, reason: string | null | undefined) => out.push({ at, text: reason ? `${text}: ${reason}` : text });
  const byRecorded = <V extends { recordedAt: string; id: string }>(versions: readonly V[]) =>
    [...versions].sort((a, b) => (a.recordedAt === b.recordedAt ? (a.id < b.id ? -1 : 1) : a.recordedAt < b.recordedAt ? -1 : 1));
  const areaName = (id: string) => {
    const c = sources.categories.find((x) => x.id === id);
    return c ? byRecorded(c.versions).at(-1)!.name : t("report.another-area");
  };

  for (const c of sources.categories) {
    const versions = byRecorded(c.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      const on = shortDay(v.effectiveOn);
      if (!before) return say(v.recordedAt, t("report.area-added", { name: v.name, level: v.level, on }), v.reason);
      if (v.retired && !before.retired) return say(v.recordedAt, t("report.area-retired", { name: before.name, on }), v.reason);
      const parts: string[] = [];
      if (v.name !== before.name) parts.push(t("report.renamed", { name: v.name }));
      if (v.level !== before.level) parts.push(t("report.from-to", { before: before.level, after: v.level }));
      if (v.tasksPriority !== before.tasksPriority) parts.push(t("report.area-tasks", { before: before.tasksPriority, after: v.tasksPriority }));
      if (parts.length > 0) say(v.recordedAt, t("report.changed", { name: before.name, on, parts: parts.join("; ") }), v.reason);
    });
  }
  for (const g of sources.goals) {
    const versions = byRecorded(g.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      const on = shortDay(v.effectiveOn);
      if (!before) return say(v.recordedAt, t("report.goal-added", { name: v.name, area: areaName(v.categoryId), on, style: describeConfig(v.config) }), v.reason);
      if (v.retired && !before.retired) return say(v.recordedAt, t("report.goal-stopped", { name: before.name, on }), v.reason);
      const parts: string[] = [];
      if (v.name !== before.name) parts.push(t("report.renamed", { name: v.name }));
      const was = describeConfig(before.config);
      const now = describeConfig(v.config);
      if (was !== now) parts.push(t("report.from-to", { before: was, after: now }));
      if (v.priority !== before.priority) parts.push(t("report.priority", { before: before.priority.toLowerCase(), after: v.priority.toLowerCase() }));
      if (!!v.elevated !== !!before.elevated) parts.push(v.elevated ? t("report.elevated-on") : t("report.elevated-off"));
      if (v.categoryId !== before.categoryId) parts.push(t("report.moved", { area: areaName(v.categoryId) }));
      if (parts.length > 0) say(v.recordedAt, t("report.changed", { name: before.name, on, parts: parts.join("; ") }), v.reason);
    });
  }
  for (const s of sources.signals) {
    const versions = byRecorded(s.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      const on = shortDay(v.effectiveOn);
      if (!before) say(v.recordedAt, t("report.signal-added", { name: v.name, on }), v.reason);
      else if (v.retired && !before.retired) say(v.recordedAt, t("report.signal-stopped", { name: before.name, on }), v.reason);
      else if (v.name !== before.name) say(v.recordedAt, t("report.signal-renamed", { name: before.name, on, "new-name": v.name }), v.reason);
    });
  }
  for (const task of sources.tasks) {
    const versions = byRecorded(task.versions);
    versions.forEach((v, i) => {
      const before = versions[i - 1];
      if (!before || !inWindow(v.recordedAt)) return;
      if (v.status === "dropped" && before.status !== "dropped") say(v.recordedAt, t("report.task-dropped", { title: v.title }), v.reason);
      else if (v.status === "open" && v.quarter !== before.quarter) say(v.recordedAt, t("report.task-carried", { title: v.title, quarter: `${v.quarter.slice(5)} ${v.quarter.slice(0, 4)}` }), v.reason);
    });
  }
  for (const item of sources.trajectory) {
    const versions = byRecorded(item.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      if (item.kind === "stepping-stone") {
        if (!before) say(v.recordedAt, `${t("report.stone-added", { text: v.text })}${item.stage === "far" ? t("report.stone-far-out") : ""}`, v.reason);
        else if (v.retired && !before.retired) say(v.recordedAt, t("report.stone-aside", { text: before.text }), v.reason);
        else if (v.text !== before.text) say(v.recordedAt, t("report.stone-reworded", { before: before.text, after: v.text }), v.reason);
        return;
      }
      const area = item.categoryId ? sources.categories.find((c) => c.id === item.categoryId) : undefined;
      const what = `${trajectoryWords(item.kind)}${area ? ` ${t("report.for-area", { name: byRecorded(area.versions).at(-1)!.name })}` : ""}`;
      if (!before || v.text !== before.text) say(v.recordedAt, before ? t("report.trajectory-changed", { what, text: v.text }) : t("report.trajectory-written", { what, text: v.text }), v.reason);
    });
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).map((c) => c.text);
}
