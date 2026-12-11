/**
 * A meeting's report (ADR-0002, ADR-0013): one Markdown "stone", written once
 * at the end of each meeting. Yearly meetings lay this year's stone, a large
 * one; quarterly meetings a small one (ADR-0016).
 *
 * It reads top to bottom like a record of the meeting: the header (type,
 * date, age, duration), felt beside tracked scores with the gaps called out
 * (felt only at the first meeting), the reflection in the user's own words
 * (each follow-up beside its question), Memories, the changes with their reasons, and the plan going forward. No
 * raw daily data, and never the birth date: only the age.
 *
 * Pure: `buildReport` takes plain data and returns text.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { Category, Goal, Signal, Task, TrajectoryItem } from "../data/types.ts";
import { aboutDuration } from "./time.ts";
import { ALL_WATCHED_WORDS, WATCHED_WORDS, gapWords, overflowWords } from "./reveal.ts";
import { describeConfig } from "./styles.ts";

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
  readonly goals: readonly { readonly name: string; readonly target: string; readonly priority: string; readonly elevated: boolean }[];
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
  readonly memories: readonly string[];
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
  return input.kind === "yearly"
    ? `${input.date} Waystone, this year's stone (${input.label}).md`
    : `${input.date} Waystone, a small stone (${input.label}).md`;
}

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
const num = (n: number | null) => (n === null ? "–" : String(Math.round(n)));

function scoresSection(input: ReportInput): string[] {
  const { overall, areas } = input.scores;
  const out = ["## Scores", ""];
  if (input.first) {
    out.push("Felt scores only: this was the first meeting, before anything was tracked.", "");
    out.push("| | Felt | Why |", "|---|---:|---|", `| **Overall** | ${num(overall.felt)} | |`);
    for (const a of areas) out.push(`| ${cell(a.name)} | ${num(a.felt)} | ${cell(a.note ?? "")} |`);
    return [...out, ""];
  }
  const row = (name: string, p: ScorePair & { readonly watched?: boolean }, extra = "") =>
    `| ${name} | ${num(p.felt)} | ${num(p.tracked)} | ${cell(p.watched ? WATCHED_WORDS : gapWords(p.felt, p.tracked === null ? null : Math.round(p.tracked)))}${extra} |`;
  out.push("Felt first, blind; then what was tracked.", "");
  const allWatched = areas.length > 0 && areas.every((a) => a.watched);
  out.push("| | Felt | Tracked | The gap |", "|---|---:|---:|---|", allWatched ? `| **Overall** | ${num(overall.felt)} | ${num(overall.tracked)} | ${ALL_WATCHED_WORDS} |` : row("**Overall**", overall));
  if (areas.length > 0) {
    out.push("", "### By area", "", "| Area | Felt | Tracked | The gap |", "|---|---:|---:|---|");
    for (const a of areas) out.push(row(cell(a.name), a));
    const notes = areas.filter((a) => a.note);
    if (notes.length > 0) out.push("", ...notes.map((a) => `- ${a.name}, felt: ${a.note}`));
  }
  const withGoals = areas.filter((a) => a.goals.length > 0);
  if (withGoals.length > 0) {
    out.push("", "### By goal", "");
    for (const a of withGoals) {
      out.push(`**${a.name}**`, "", "| Goal | Felt | Tracked | The gap |", "|---|---:|---:|---|");
      for (const g of a.goals) out.push(row(cell(g.name), g, g.overflow !== null ? ` ${overflowWords(g.overflow)}` : ""));
      out.push("");
    }
    out.pop();
  }
  return [...out, ""];
}

function planSection(input: ReportInput): string[] {
  const { plan } = input;
  const out = ["## The plan going forward", "", `### ${plan.label}`, ""];
  out.push(plan.focus ? `The focus: **${plan.focus}**.` : "No single focus.", "");
  for (const area of plan.areas) {
    out.push(`**${area.name}** (${area.level})`, "");
    if (area.goals.length === 0 && area.tasks.length === 0) out.push("- No goals yet: watching it this quarter.");
    for (const g of area.goals) out.push(`- ${g.name}: ${g.target}, ${g.priority.toLowerCase()} priority${g.elevated ? ", Elevated" : ""}`);
    for (const t of area.tasks) {
      const notes = [t.dueOn ? `due ${shortDay(t.dueOn)}` : null, t.carried ? "carried forward" : null, t.addedOn ? `added ${shortDay(t.addedOn)}` : null].filter(Boolean);
      out.push(`- [ ] ${t.title}${notes.length > 0 ? ` (${notes.join(", ")})` : ""}`);
    }
    out.push("");
  }
  const t = plan.trajectory;
  const areaLines = (key: "vision" | "tenYear" | "fiveYear") =>
    (t.areas ?? []).flatMap((a) => (a[key] ? [`  - ${a.name}: ${a[key]}`] : []));
  out.push("### The trajectory", "");
  out.push(`- **30-year vision:** ${t.vision ?? "still to come"}`, ...areaLines("vision"));
  out.push(`- **10-year mark:** ${t.tenYear ?? "still to come"}`, ...areaLines("tenYear"));
  if ((t.farStones ?? []).length > 0) out.push("- **Stepping stones, five to ten years:**", ...t.farStones!.map((s) => `  - ${s}`));
  out.push(`- **5-year mark:** ${t.fiveYear ?? "still to come"}`, ...areaLines("fiveYear"));
  if (t.stones.length > 0) out.push(t.farStones === undefined ? "- **Stepping stones:**" : "- **Stepping stones, now to five years:**", ...t.stones.map((s) => `  - ${s}`));
  return [...out, ""];
}

export function buildReport(input: ReportInput): string {
  const title = input.kind === "yearly" ? `# This year's stone: ${input.label}` : `# A small stone: ${input.label}`;
  const header = [
    input.kind === "yearly" ? (input.first ? "The first yearly meeting" : "Yearly meeting") : "Quarterly meeting",
    reportDay(input.date),
    input.age === null ? null : `age ${input.age}`,
    input.minutes === null ? null : `took ${aboutDuration(input.minutes)}`,
  ].filter(Boolean);
  const answered = input.answers.filter((a) => a.answer.trim() !== "");
  const lines = [
    title,
    "",
    `*${header.join(" · ")}*`,
    "",
    ...scoresSection(input),
    "## Reflection",
    "",
    ...(answered.length === 0 ? ["Nothing written this time.", ""] : answered.flatMap((a) => [`**${a.prompt}**`, "", a.answer.trim(), ""])),
    "## Memories",
    "",
    ...(input.memories.length === 0 ? ["None this time."] : input.memories.map((m) => `- ${m}`)),
    "",
    "## Changes",
    "",
    ...(input.first
      ? ["This is the first stone, so nothing has changed yet."]
      : input.changes.length === 0
        ? ["Nothing changed since the last meeting."]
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

const TRAJECTORY_WORDS = { vision: "Your 30-year vision", "ten-year": "Your 10-year mark", "five-year": "Your 5-year mark" } as const;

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
    return c ? byRecorded(c.versions).at(-1)!.name : "another area";
  };

  for (const c of sources.categories) {
    const versions = byRecorded(c.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      const on = shortDay(v.effectiveOn);
      if (!before) return say(v.recordedAt, `Added the area ${v.name} (${v.level}) ${on}`, v.reason);
      if (v.retired && !before.retired) return say(v.recordedAt, `Retired the area ${before.name} ${on}`, v.reason);
      const parts: string[] = [];
      if (v.name !== before.name) parts.push(`renamed to ${v.name}`);
      if (v.level !== before.level) parts.push(`from ${before.level} to ${v.level}`);
      if (v.tasksPriority !== before.tasksPriority) parts.push(`its tasks from ${before.tasksPriority} to ${v.tasksPriority} priority`);
      if (parts.length > 0) say(v.recordedAt, `${before.name} changed ${on}: ${parts.join("; ")}`, v.reason);
    });
  }
  for (const g of sources.goals) {
    const versions = byRecorded(g.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      const on = shortDay(v.effectiveOn);
      if (!before) return say(v.recordedAt, `Added the goal ${v.name} to ${areaName(v.categoryId)} ${on}, ${describeConfig(v.config)}`, v.reason);
      if (v.retired && !before.retired) return say(v.recordedAt, `Stopped tracking ${before.name} ${on}`, v.reason);
      const parts: string[] = [];
      if (v.name !== before.name) parts.push(`renamed to ${v.name}`);
      const was = describeConfig(before.config);
      const now = describeConfig(v.config);
      if (was !== now) parts.push(`from ${was} to ${now}`);
      if (v.priority !== before.priority) parts.push(`from ${before.priority.toLowerCase()} to ${v.priority.toLowerCase()} priority`);
      if (!!v.elevated !== !!before.elevated) parts.push(v.elevated ? "marked Elevated" : "no longer Elevated");
      if (v.categoryId !== before.categoryId) parts.push(`moved to ${areaName(v.categoryId)}`);
      if (parts.length > 0) say(v.recordedAt, `${before.name} changed ${on}: ${parts.join("; ")}`, v.reason);
    });
  }
  for (const s of sources.signals) {
    const versions = byRecorded(s.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      const on = shortDay(v.effectiveOn);
      if (!before) say(v.recordedAt, `Started rating the Signal ${v.name} ${on}`, v.reason);
      else if (v.retired && !before.retired) say(v.recordedAt, `Stopped rating ${before.name} ${on}`, v.reason);
      else if (v.name !== before.name) say(v.recordedAt, `${before.name} renamed ${on} to ${v.name}`, v.reason);
    });
  }
  for (const t of sources.tasks) {
    const versions = byRecorded(t.versions);
    versions.forEach((v, i) => {
      const before = versions[i - 1];
      if (!before || !inWindow(v.recordedAt)) return;
      if (v.status === "dropped" && before.status !== "dropped") say(v.recordedAt, `Dropped the task ${v.title}`, v.reason);
      else if (v.status === "open" && v.quarter !== before.quarter) say(v.recordedAt, `Carried the task ${v.title} forward to ${v.quarter.slice(5)} ${v.quarter.slice(0, 4)}`, v.reason);
    });
  }
  for (const item of sources.trajectory) {
    const versions = byRecorded(item.versions);
    versions.forEach((v, i) => {
      if (!inWindow(v.recordedAt)) return;
      const before = versions[i - 1];
      if (item.kind === "stepping-stone") {
        if (!before) say(v.recordedAt, `Added the stepping stone "${v.text}"${item.stage === "far" ? ", five to ten years out" : ""}`, v.reason);
        else if (v.retired && !before.retired) say(v.recordedAt, `Set aside the stepping stone "${before.text}"`, v.reason);
        else if (v.text !== before.text) say(v.recordedAt, `Reworded the stepping stone "${before.text}" to "${v.text}"`, v.reason);
        return;
      }
      const area = item.categoryId ? sources.categories.find((c) => c.id === item.categoryId) : undefined;
      const what = `${TRAJECTORY_WORDS[item.kind]}${area ? ` for ${byRecorded(area.versions).at(-1)!.name}` : ""}`;
      if (!before || v.text !== before.text) say(v.recordedAt, `${what} ${before ? "changed" : "was written"}: "${v.text}"`, v.reason);
    });
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).map((c) => c.text);
}
