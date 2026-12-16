/**
 * The full record at the foot of every report (ADR-0032): everything the
 * meeting knew, in a plain-text block a person can still read, laid out the
 * same way every time so a saved report can one day be read back into
 * Waystone. Nothing reads it back yet. The layout is documented in
 * `docs/report-record.md`; change it only with that file, and never in a way
 * that leaves older reports unreadable.
 *
 * Its labels are a file format, not the interface's words: they live here,
 * not in `content/`, so a wording change can never break a reader.
 *
 * Pure: plain data in, text out (without the ```text fence).
 */
import { addDays, daysOf, mondayOf, quarterOf, quarterSpan, type Day, type Span } from "../../../src/scoring/days.ts";
import { resolveCheckIns } from "../../../src/scoring/check-ins.ts";
import { versionOn } from "../../../src/scoring/history.ts";
import { concreteTargets } from "../../../src/scoring/styles/qualitative.ts";
import type { Category, CheckIn, CheckInValue, FeltScore, Goal, Profile, Signal, SignalRating, StyleConfig, Task, TrajectoryItem } from "../data/types.ts";
import type { TrackedScores } from "./period-scores.ts";

export interface RecordInput {
  readonly profile: Profile;
  readonly meeting: {
    readonly kind: "quarterly" | "yearly";
    /** "Q1 2027" or "2026". */
    readonly label: string;
    readonly periodStart: Day;
    readonly periodEnd: Day;
    /** Local "YYYY-MM-DD HH:MM". */
    readonly started: string;
    readonly finished: string;
  };
  /** Everything as it stood at the meeting's end, retired items and every version included. */
  readonly categories: readonly Category[];
  readonly goals: readonly Goal[];
  readonly signals: readonly Signal[];
  readonly tasks: readonly Task[];
  readonly trajectory: readonly TrajectoryItem[];
  /** The plan's focus: its quarter ("2027-Q2") and area, if one was chosen. */
  readonly focus: { readonly quarter: string; readonly categoryId: string | null } | null;
  readonly felt: readonly FeltScore[];
  /** Null at the first meeting. */
  readonly tracked: TrackedScores | null;
  /** The buckets of the questions drawn, in order. */
  readonly questions: readonly string[];
  readonly nudges: readonly { readonly nudge: string; readonly position: number }[];
  /** The days logged, and logged by the meeting's end; null when nothing was tracked (the first meeting). */
  readonly log: { readonly span: Span; readonly checkIns: readonly CheckIn[]; readonly ratings: readonly SignalRating[] } | null;
}

type Stamped = { readonly id: string; readonly recordedAt: string; readonly effectiveOn: Day; readonly retired: boolean; readonly reason?: string };

const byRecorded = <V extends { recordedAt: string; id: string }>(versions: readonly V[]) =>
  [...versions].sort((a, b) => (a.recordedAt === b.recordedAt ? (a.id < b.id ? -1 : 1) : a.recordedAt < b.recordedAt ? -1 : 1));
const why = (reason: string | null | undefined) => (reason ? ` (${reason.replace(/\s*\n\s*/g, " ")})` : "");
const quote = (text: string) => `"${text.replace(/\s*\n\s*/g, " ")}"`;
const pad = (text: string, width: number) => text.padEnd(width);
const lower = (text: string) => text.toLowerCase();
const quarterName = (quarter: string) => `${quarter.slice(5)} ${quarter.slice(0, 4)}`;

/**
 * A field's history: its first value, then each change as "→ new on date
 * (reason)". `of` gives the value, or null where the field doesn't apply.
 */
function history<V extends Stamped>(versions: readonly V[], of: (v: V) => string | null): string {
  let out = "";
  let last: string | null = null;
  versions.forEach((v, i) => {
    const value = of(v);
    if (value === null || value === last) return;
    out += i === 0 || last === null ? value : ` → ${value} on ${v.effectiveOn}${why(v.reason)}`;
    last = value;
  });
  return out;
}

/** Added and, if so, retired: "from 2027-02-10 (Moved)", "· stopped 2027-03-01 (…)". */
function lifespan<V extends Stamped>(versions: readonly V[], stopped: string): string {
  const first = versions[0]!;
  const retired = versions.findIndex((v, i) => i > 0 && v.retired);
  return `from ${first.effectiveOn}${why(first.reason)}${retired > 0 ? ` · ${stopped} ${versions[retired]!.effectiveOn}${why(versions[retired]!.reason)}` : ""}`;
}

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : String(n));
const amount = (n: number, unit: string | undefined) => `${Number(n.toFixed(2))}${unit?.trim() ? ` ${unit.trim()}` : ""}`;

/** A goal's settings in the record's own fixed words: "3 a week", "at most 2 a week", "sessions of 90 min, 4 a week". */
export function recordConfig(config: StyleConfig): string {
  switch (config.style) {
    case "frequency":
      return `${times(config.times)} a ${config.per}`;
    case "negative-frequency":
      return config.limit === 0 ? `none a ${config.per}` : `at most ${Number(config.limit.toFixed(2))} a ${config.per}`;
    case "qualitative":
      if (config.kind === "vague") return `${config.sessionsPerWeek} sessions a week`;
      if (config.sessionsPerWeek !== undefined) {
        return config.target.per === "session"
          ? `sessions of ${amount(config.target.amount, config.unit)}, ${config.sessionsPerWeek} a week`
          : `${amount(config.target.amount, config.unit)} a ${config.target.per}, ${config.sessionsPerWeek} sessions a week`;
      }
      return `${amount(config.target.amount, config.unit)} a ${config.target.per}${config.sessions ? `, ${config.sessions.count} ${config.sessions.label?.trim() || "sessions"} a ${config.sessions.per}` : ""}`;
    case "rating":
      return `rated ${config.cadence}, aiming for ${config.target}${config.start !== undefined ? `, started at ${config.start}` : ""}`;
  }
}

/** Entries joined by " · ", wrapped before `width` characters, each line indented two spaces. */
function wrapped(entries: readonly string[], width = 100): string[] {
  const lines: string[] = [];
  let line = "";
  for (const e of entries) {
    if (line && line.length + 3 + e.length > width - 2) {
      lines.push(`  ${line}`);
      line = e;
    } else line = line ? `${line} · ${e}` : e;
  }
  if (line) lines.push(`  ${line}`);
  return lines;
}

// ---------------------------------------------------------------- the daily log

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayName = (day: Day) => `${Number(day.slice(8))} ${MONTH_NAMES[Number(day.slice(5, 7)) - 1]}`;

/** Goals whose amounts are written in half-hours: minutes or hours. */
function inHalfHours(config: StyleConfig): number | null {
  if (config.style !== "qualitative" || config.kind !== "concrete") return null;
  const unit = (config.unit ?? "").trim().toLowerCase();
  if (/^(m|min|mins|minute|minutes)$/.test(unit)) return 30;
  if (/^(h|hr|hrs|hour|hours)$/.test(unit)) return 0.5;
  return null;
}

const digit = (n: number) => (n <= 0 ? "-" : n > 9 ? "+" : String(n));

/**
 * One day of one goal, one character: a digit for what was logged (+ above 9),
 * - for a logged zero (or not done), · for nothing logged, a space when the
 * goal wasn't active.
 */
export function logChar(config: StyleConfig | null, value: NonNullable<CheckInValue> | undefined): string {
  if (config === null) return " ";
  if (value === undefined) return "·";
  if ("count" in value) return digit(value.count);
  if ("amount" in value) {
    const half = inHalfHours(config);
    if (half !== null) return digit(Math.round(value.amount / half));
    if (config.style === "qualitative" && config.kind === "concrete") {
      const per = concreteTargets(config).perSession;
      return value.amount <= 0 ? "-" : digit(Math.max(1, Math.round(per > 0 ? value.amount / per : value.amount)));
    }
    return digit(Math.round(value.amount));
  }
  if ("done" in value) return value.done ? "1" : "-";
  return value.rating >= 10 ? "X" : digit(value.rating);
}

/** The ruler over a stretch of days: a month's first letter on its first day, | on a Monday. */
export function ruler(days: readonly Day[]): string {
  return days.map((d, i) => (d.endsWith("-01") || i === 0 ? MONTH_NAMES[Number(d.slice(5, 7)) - 1]![0] : mondayOf(d) === d ? "|" : " ")).join("");
}

/** The latest rating of each calendar week from `span`'s first Monday on: a number, or · for none. */
function weekly(span: Span, rated: readonly { day: Day; rating: number | null; at: string }[]): string {
  const out: string[] = [];
  for (let monday = mondayOf(span.start); monday <= span.end; monday = addDays(monday, 7)) {
    const sunday = addDays(monday, 6);
    const r = rated.filter((x) => x.day >= monday && x.day <= sunday && x.rating !== null).sort((a, b) => (a.at < b.at ? -1 : 1)).at(-1);
    out.push(r ? String(r.rating) : "·");
  }
  return out.join(" ");
}

function dailyLog(input: RecordInput, log: NonNullable<RecordInput["log"]>): string[] {
  const latestName = (g: Goal) => byRecorded(g.versions).at(-1)!.name;
  const active = input.goals.filter((g) => daysOf(log.span).some((d) => versionOn(g.versions, d) && !versionOn(g.versions, d)!.retired));
  const isPeriodRating = (g: Goal) => {
    const c = byRecorded(g.versions).at(-1)!.config;
    return c.style === "rating" && c.cadence !== "daily";
  };
  const daily = active.filter((g) => !isPeriodRating(g));
  const rated = active.filter(isPeriodRating);
  const signals = input.signals.filter((s) => log.ratings.some((r) => r.signalId === s.id));
  const names = [...active.map(latestName), ...signals.map((s) => byRecorded(s.versions).at(-1)!.name)];
  const width = Math.max(0, ...names.map((n) => n.length)) + 1;
  const halves = daily.filter((g) => g.versions.some((v) => inHalfHours(v.config) !== null)).map(latestName);
  const out = [
    `Daily log, ${dayName(log.span.start)} to ${dayName(log.span.end)}. Number = logged, - = logged zero, · = nothing logged.${halves.length > 0 ? ` ${halves.join(", ")} in half-hours.` : ""}`,
  ];
  // A yearly meeting's log: one block a quarter.
  const blocks: { label: string | null; span: Span }[] = [];
  if (input.meeting.kind === "yearly") {
    for (let day = log.span.start; day <= log.span.end; ) {
      const { year, quarter } = quarterOf(day);
      const q = quarterSpan(year, quarter);
      const end = q.end < log.span.end ? q.end : log.span.end;
      blocks.push({ label: `Q${quarter} ${year}`, span: { start: day, end } });
      day = addDays(end, 1);
    }
  } else blocks.push({ label: null, span: log.span });
  for (const block of blocks) {
    const days = daysOf(block.span);
    if (block.label) out.push(block.label);
    out.push(`${pad("", width)}${ruler(days)}`.trimEnd());
    for (const g of daily) {
      const values = resolveCheckIns(log.checkIns.filter((c) => c.goalId === g.id));
      const chars = days.map((d) => {
        const v = versionOn(g.versions, d);
        return logChar(v && !v.retired ? v.config : null, values.get(d));
      });
      out.push(`${pad(latestName(g), width)}${chars.join("")}`.trimEnd());
    }
  }
  for (const g of rated) {
    const cadence = (byRecorded(g.versions).at(-1)!.config as Extract<StyleConfig, { style: "rating" }>).cadence;
    const values = resolveCheckIns(log.checkIns.filter((c) => c.goalId === g.id));
    const ratings = [...values.entries()].map(([day, v]) => ({ day, rating: "rating" in v && typeof v.rating === "number" ? v.rating : null, at: day }));
    out.push(`${pad(latestName(g), width)}${cadence === "monthly" ? "monthly" : "weekly"} ${weekly(log.span, ratings)}`);
  }
  for (const s of signals) {
    const ratings = log.ratings.filter((r) => r.signalId === s.id).map((r) => ({ day: r.day, rating: r.rating, at: r.loggedAt }));
    out.push(`${pad(byRecorded(s.versions).at(-1)!.name, width)}weekly ${weekly(log.span, ratings)}`);
  }
  return out;
}

// ---------------------------------------------------------------- the record

const MARK_LABELS = { vision: "30-year vision", "ten-year": "10-year mark", "five-year": "5-year mark" } as const;

export function buildRecord(input: RecordInput): string {
  const { profile, meeting } = input;
  const areaName = (id: string) => {
    const c = input.categories.find((x) => x.id === id);
    return c ? byRecorded(c.versions).at(-1)!.name : "?";
  };
  const faith = profile.faith ? `faith: ${profile.faith}${profile.tradition ? ` (${profile.tradition})` : ""}` : null;
  const out: string[] = [
    [profile.name ?? "", profile.birthday ? `born ${profile.birthday}` : null, faith].filter((x) => x !== null && x !== "").join(" · "),
    `Meeting: ${meeting.kind} ${meeting.label} · ${meeting.periodStart} to ${meeting.periodEnd} · started ${meeting.started} · finished ${meeting.finished.slice(0, 10) === meeting.started.slice(0, 10) ? meeting.finished.slice(11) : meeting.finished}`,
    "",
  ];

  // Areas, every version.
  const areas = input.categories.map((c) => byRecorded(c.versions));
  const areaWidth = Math.max(0, ...areas.map((v) => v.at(-1)!.name.length)) + 2;
  out.push("Areas");
  for (const [i, versions] of areas.entries()) {
    const id = input.categories[i]!.id;
    const name = versions.at(-1)!.name;
    const renamed = history(versions, (v) => v.name);
    const focus = input.focus?.categoryId === id ? ` · focus ${quarterName(input.focus.quarter)}` : "";
    out.push(
      `  ${pad(name, areaWidth)}${history(versions, (v) => v.level)} · tasks ${lower(history(versions, (v) => v.tasksPriority))} · ${lifespan(versions, "retired")}${renamed !== name ? ` · named ${renamed}` : ""}${focus}`,
    );
  }

  // Goals, every version.
  const goals = input.goals.map((g) => byRecorded(g.versions));
  const goalWidth = Math.max(0, ...goals.map((v) => v.at(-1)!.name.length)) + 2;
  const goalAreaWidth = Math.max(0, ...goals.map((v) => areaName(v.at(-1)!.categoryId).length)) + 2;
  out.push("", "Goals");
  for (const versions of goals) {
    const name = versions.at(-1)!.name;
    const renamed = history(versions, (v) => v.name);
    const moved = history(versions, (v) => areaName(v.categoryId));
    const elevated = versions.some((v) => v.elevated) ? ` · ${history(versions, (v) => (v.elevated ? "elevated" : "not elevated"))}` : "";
    out.push(
      `  ${pad(name, goalWidth)}${pad(areaName(versions.at(-1)!.categoryId), goalAreaWidth)}${history(versions, (v) => recordConfig(v.config))} · ${lower(history(versions, (v) => v.priority))}${elevated} · ${lifespan(versions, "stopped")}${renamed !== name ? ` · named ${renamed}` : ""}${moved.includes(" → ") ? ` · area ${moved}` : ""}`,
    );
  }

  if (input.signals.length > 0) {
    out.push("", "Signals");
    for (const s of input.signals) {
      const versions = byRecorded(s.versions);
      const name = versions.at(-1)!.name;
      const renamed = history(versions, (v) => v.name);
      out.push(`  ${name} · ${lifespan(versions, "stopped")}${renamed !== name ? ` · named ${renamed}` : ""}`);
    }
  }

  // Tasks: each version's quarter, status and dates.
  if (input.tasks.length > 0) {
    const tasks = input.tasks.map((task) => ({ task, versions: byRecorded(task.versions) }));
    const titleWidth = Math.max(0, ...tasks.map((x) => x.versions.at(-1)!.title.length)) + 2;
    const taskAreaWidth = Math.max(0, ...tasks.map((x) => areaName(x.versions.at(-1)!.categoryId).length)) + 2;
    out.push("", "Tasks");
    for (const { task, versions } of tasks) {
      const v = versions.at(-1)!;
      const quarters = versions.reduce<string[]>((acc, x, i) => {
        if (i === 0) return [quarterName(x.quarter)];
        if (x.quarter !== versions[i - 1]!.quarter) acc.push(`→ ${quarterName(x.quarter)} on ${x.recordedAt.slice(0, 10)}${why(x.reason)}`);
        return acc;
      }, []);
      const status =
        v.status === "done" ? `done ${v.doneOn ?? ""}`.trim() : v.status === "dropped" ? `dropped ${v.recordedAt.slice(0, 10)}${why(v.reason)}` : "open";
      out.push(
        `  ${pad(v.title, titleWidth)}${pad(areaName(v.categoryId), taskAreaWidth)}${quarters.join(" ")} · ${lower(v.priority)} · ${status}${v.dueOn ? ` · due ${v.dueOn}` : ""} · added ${task.addedOn}`,
      );
    }
  }

  // The trajectory: the whole-life marks and the stepping stones (no area marks: ADR-0032).
  const whole = input.trajectory.filter((i) => i.categoryId === null);
  const marks = (["vision", "ten-year", "five-year"] as const).flatMap((kind) => whole.filter((i) => i.kind === kind).map((i) => ({ label: MARK_LABELS[kind], item: i })));
  const stones = (["near", "far"] as const).flatMap((stage) =>
    whole
      .filter((i) => i.kind === "stepping-stone" && (i.stage ?? "near") === stage)
      .sort((a, b) => byRecorded(a.versions).at(-1)!.position - byRecorded(b.versions).at(-1)!.position)
      .map((item) => ({ label: `stone, ${stage === "near" ? "now to 5 years" : "5 to 10 years"}`, item })),
  );
  if (marks.length + stones.length > 0) {
    const width = Math.max(...[...marks, ...stones].map((x) => x.label.length)) + 2;
    out.push("", "Trajectory");
    for (const { label, item } of [...marks, ...stones]) {
      const versions = byRecorded(item.versions);
      out.push(`  ${pad(label, width)}${history(versions, (v) => (v.retired ? null : quote(v.text)))} · ${lifespan(versions, "set aside")}`);
    }
  }

  // Felt scores, then the exact tracked ones.
  const nameOfGoal = (id: string | null) => {
    const g = input.goals.find((x) => x.id === id);
    return g ? byRecorded(g.versions).at(-1)!.name : "?";
  };
  const feltEntry = (f: FeltScore) =>
    `${f.scope === "overall" ? "Overall" : f.scope === "category" ? areaName(f.categoryId ?? "") : nameOfGoal(f.goalId)} ${f.score}${f.note ? ` ${quote(f.note)}` : ""}`;
  const entered = input.felt.map((f) => f.enteredAt.slice(0, 10)).sort().at(-1);
  out.push("", `Felt scores${entered ? ` (entered ${entered})` : ""}`);
  const scoped = (scope: FeltScore["scope"]) => input.felt.filter((f) => f.scope === scope).map(feltEntry);
  out.push(...wrapped([...scoped("overall"), ...scoped("category")]), ...wrapped(scoped("goal")));
  if (input.felt.length === 0) out.push("  none");

  if (input.tracked) {
    const exact = (n: number | null) => (n === null ? "–" : n.toFixed(1));
    const { overall, areas: tracked } = input.tracked;
    out.push("", "Tracked scores, exact");
    out.push(...wrapped([`Overall ${exact(overall)}`, ...tracked.map((a) => `${a.name} ${exact(a.tracked)}`)]));
    const goalEntries = tracked.flatMap((a) =>
      a.goals.map((g) => `${g.name} ${exact(g.tracked)}${g.actual !== null && g.tracked !== null && Math.abs(g.actual - g.tracked) >= 0.05 ? ` (raw ${g.actual.toFixed(1)})` : ""}`),
    );
    out.push(...wrapped(goalEntries));
  }

  out.push("", `Questions drawn: ${input.questions.length > 0 ? input.questions.join(", ") : "none"}`);
  out.push(`Memory nudges: ${input.nudges.length > 0 ? input.nudges.map((n) => `${quote(n.nudge)} (spot ${n.position + 1})`).join(", ") : "none"}`);

  if (input.log) out.push("", ...dailyLog(input, input.log));
  return out.join("\n").replace(/[ \t]+$/gm, "");
}
