import { describe, expect, it } from "vitest";
import type { Category, Goal, Task, TrajectoryItem } from "../../../app/src/data/types.ts";
import { longDate } from "../../../app/src/logic/dates-format.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { buildReport, describeChanges, memoriesByYear, reportFileName, type ReportInput } from "../../../app/src/logic/report.ts";

/*
 * The report's words are Noah's (content/interface/meetings.txt, and the
 * shared pieces in shared.txt): expected text is built from them, never
 * pinned. What the code adds is checked as it is: the Markdown, the table,
 * the numbers, the dates and the user's own words.
 */
const t = copyFrom("interface/meetings.txt");
const shared = copyFrom("interface/shared.txt");
const below = (count: number) => t("reveal.below", { points: t("reveal.points", { count }) });
const better = (count: number) => t("reveal.better", { points: t("reveal.points", { count }) });
const OVERALL = `**${t("report.overall")}**`;
const MEMORIES = `## ${t("report.memories")}`;
const CHANGES = `## ${t("report.changes")}`;
const fromYear = (year: number) => `**${t("report.memories-year", { year })}**`;
const growth = shared("rating.growth", { start: 4, lately: 5 });

// Invented example data. The birthday behind `age` is 1990-04-12; it must never appear.
const quarterly: ReportInput = {
  kind: "quarterly",
  first: false,
  label: "Q1 2027",
  date: "2027-03-24",
  age: 36,
  minutes: 52,
  scores: {
    overall: { felt: 70, tracked: 61.4 },
    areas: [
      { name: "Health", felt: 65, tracked: 40, note: "Knee trouble", goals: [
        { name: "Run", felt: 60, tracked: 30, overflow: null },
        { name: "Sleep | rest", felt: 90, tracked: 100, overflow: 130 },
      ] },
      { name: "Work", felt: 70, tracked: 72, note: null, goals: [] },
    ],
  },
  answers: [
    { prompt: "What went well?", answer: "The new routine.\n\nMornings stuck." },
    { prompt: "What did you skip?", answer: "  " },
  ],
  memories: [{ text: "Swimming in the lake", year: 2027 }],
  changes: ["Run changed 5 Apr from 3 times a week to twice a week: knee"],
  plan: {
    label: "Q2 2027",
    focus: "Health",
    areas: [
      { name: "Health", level: "Core", goals: [
        { name: "Run", target: "twice a week", priority: "High", elevated: true },
        { name: "Handling conflict", target: "rated weekly, aiming for 6", priority: "Medium", elevated: false, growth },
      ], tasks: [
        { title: "Book the physio", dueOn: "2027-04-20", carried: true, addedOn: null },
        { title: "Buy shoes", dueOn: null, carried: false, addedOn: "2027-02-03" },
      ] },
      { name: "Work", level: "Important", goals: [], tasks: [] },
    ],
    trajectory: { vision: "A quiet house by the sea", tenYear: "Own a small boat", fiveYear: null, stones: ["Learn to sail"] },
  },
};

describe("a report", () => {
  const md = buildReport(quarterly);

  it("reads like the meeting, top to bottom", () => {
    const headings = md.split("\n").filter((l) => l.startsWith("#"));
    expect(headings).toEqual([
      `# ${t("report.title-quarterly", { label: "Q1 2027" })}`,
      `## ${t("report.scores")}`, `### ${t("report.by-area")}`, `### ${t("report.by-goal")}`,
      `## ${t("report.reflection")}`, `## ${t("report.memories")}`, `## ${t("report.changes")}`,
      `## ${t("report.plan")}`, "### Q2 2027", `### ${t("report.trajectory")}`,
    ]);
    const header = [t("report.kind-quarterly"), longDate("2027-03-24"), t("report.age", { age: 36 }), t("report.took", { duration: shared("time.an-hour") })];
    expect(md.split("\n")[2]).toBe(`*${header.join(" · ")}*`);
  });

  it("sets felt beside tracked, with the gaps and overflow called out", () => {
    expect(md).toContain(`| ${OVERALL} | 70 | 61 | ${t("reveal.close")} |`);
    expect(md).toContain(`| Health | 65 | 40 | ${below(25)} |`);
    expect(md).toContain(`- ${t("report.area-note", { name: "Health", note: "Knee trouble" })}`);
    expect(md).toContain(`| Sleep \\| rest | 90 | 100 | ${better(10)} ${t("reveal.overflow", { overflow: 130 })} |`);
  });

  it("keeps the user's words, Memories, changes and the plan, and leaves out empty answers", () => {
    expect(md).toContain("**What went well?**\n\nThe new routine.\n\nMornings stuck.\n");
    expect(md).not.toContain("What did you skip?");
    expect(md).toContain(`${MEMORIES}\n\n${fromYear(2027)}\n\n- Swimming in the lake\n\n${CHANGES}`);
    expect(md).toContain("- Run changed 5 Apr from 3 times a week to twice a week: knee");
    expect(md).toContain(t("report.focus", { focus: "**Health**" }));
    expect(md).toContain(`- ${t("report.goal", { name: "Run", target: "twice a week", priority: "high" })}${t("report.elevated")}\n`);
    // A 1–10 goal's growth from where it started (ADR-0028).
    expect(md).toContain(`- ${t("report.goal", { name: "Handling conflict", target: "rated weekly, aiming for 6", priority: "medium" })}. ${growth}\n`);
    expect(md).toContain(`- [ ] Book the physio (${t("report.due", { date: "20 Apr" })}, ${t("report.carried")})`);
    expect(md).toContain(`- [ ] Buy shoes (${t("report.added", { date: "3 Feb" })})`);
    expect(md).toContain(`- **${t("report.five-year")}** ${t("report.still-to-come")}`);
    expect(md).toContain("  - Learn to sail");
    expect(md.endsWith("\n")).toBe(true);
    expect(md).not.toMatch(/\n\n\n/);
  });

  it("shows an area with no goals as watched, in the scores and the plan, never as an error (ADR-0020)", () => {
    const withHome = buildReport({
      ...quarterly,
      scores: { ...quarterly.scores, areas: [...quarterly.scores.areas, { name: "Home", felt: 55, tracked: null, note: null, goals: [], watched: true }] },
    });
    expect(withHome).toContain(`| Home | 55 | – | ${t("reveal.watched")} |`);
    expect(withHome).not.toContain("NaN");
    expect(withHome).not.toContain(`**Home**\n\n| ${t("report.col-goal")}`);
    expect(md).toContain(`**Work** (Important)\n\n- ${t("report.watching")}`);
    // Every area only watched: the overall line says so.
    const allWatched = buildReport({ ...quarterly, scores: { overall: { felt: 60, tracked: null }, areas: [{ name: "Home", felt: 55, tracked: null, note: null, goals: [], watched: true }] } });
    expect(allWatched).toContain(`| ${OVERALL} | 60 | – | ${t("reveal.all-watched")} |`);
    expect(allWatched).not.toContain(`### ${t("report.by-goal")}`);
    expect(allWatched).not.toContain("NaN");
  });

  it("never shows the birth date", () => {
    expect(md).not.toMatch(/1990|04-12|12 April|April 12/);
  });

  it("has felt scores only at the first meeting, and is named for its stone", () => {
    const first = buildReport({ ...quarterly, kind: "yearly", first: true, label: "2026", date: "2026-12-31", changes: [] });
    expect(first.startsWith(`# ${t("report.title-yearly", { label: "2026" })}\n\n*${t("report.kind-first")} · ${longDate("2026-12-31")}`)).toBe(true);
    expect(first).toContain(`| ${OVERALL} | 70 | |`);
    expect(first).toContain("| Health | 65 | Knee trouble |");
    expect(first).not.toContain(`| ${t("report.col-tracked")} |`);
    expect(md).toContain(`| ${t("report.col-tracked")} |`);
    expect(first).toContain(t("report.first-changes"));
    expect(reportFileName({ kind: "yearly", label: "2026", date: "2026-12-31" })).toBe(`${t("report.file-yearly", { date: "2026-12-31", label: "2026" })}.md`);
    expect(reportFileName(quarterly)).toBe(`${t("report.file-quarterly", { date: "2027-03-24", label: "Q1 2027" })}.md`);
  });
});

describe("memories in a report carry their year (ADR-0024)", () => {
  it("groups them under their years, newest first, each year's in the order they were kept", () => {
    const groups = memoriesByYear([
      { text: "Painting the fence", year: 2026 },
      { text: "A storm over the bay", year: 2025 },
      { text: "The kite on the dunes", year: 2026 },
    ]);
    expect(groups).toEqual([
      { year: 2026, texts: ["Painting the fence", "The kite on the dunes"] },
      { year: 2025, texts: ["A storm over the bay"] },
    ]);
  });

  it("shows each year above its memories in the Markdown", () => {
    const md = buildReport({
      ...quarterly,
      memories: [
        { text: "A storm over the bay", year: 2025 },
        { text: "Painting the fence", year: 2026 },
      ],
    });
    expect(md).toContain(`${MEMORIES}\n\n${fromYear(2026)}\n\n- Painting the fence\n\n${fromYear(2025)}\n\n- A storm over the bay\n\n${CHANGES}`);
  });

  it("says so plainly when there are none, with no year", () => {
    const md = buildReport({ ...quarterly, memories: [] });
    expect(md).toContain(`${MEMORIES}\n\n${t("report.no-memories")}\n\n${CHANGES}`);
    expect(md).not.toContain(fromYear(2027));
  });
});

describe("the changes since the last meeting", () => {
  const T = (min: number) => `2027-02-12T09:${String(min).padStart(2, "0")}:00.000Z`;
  const stamp = (id: string, recordedAt: string, effectiveOn = "2027-02-12") => ({ id, recordedAt, effectiveOn, retired: false });
  const health: Category = { id: "c1", createdAt: T(0), versions: [
    { ...stamp("cv1", "2027-01-01T00:00:00.000Z", "2027-01-01"), name: "Body", level: "Important", tasksPriority: "Medium" },
    { ...stamp("cv2", T(1)), name: "Health", level: "Core", tasksPriority: "Medium", reason: "It matters more" },
  ] };
  const run: Goal = { id: "g1", createdAt: T(0), versions: [
    { ...stamp("gv1", "2027-01-01T00:00:00.000Z", "2027-01-01"), categoryId: "c1", name: "Reading", priority: "Medium", elevated: false, style: "frequency", config: { style: "frequency", per: "week", times: 3 } },
    { ...stamp("gv2", T(2)), categoryId: "c1", name: "Reading", priority: "Medium", elevated: true, style: "frequency", config: { style: "frequency", per: "week", times: 2 }, reason: "new job" },
  ] };
  const task: Task = { id: "t1", addedOn: "2027-01-05", plannedAt: null, createdAt: T(0), versions: [
    { id: "tv1", title: "Book the dentist", categoryId: "c1", priority: "High", quarter: "2027-Q1", dueOn: null, status: "open", doneOn: null, reason: null, meetingId: null, recordedAt: "2027-01-05T00:00:00.000Z" },
    { id: "tv2", title: "Book the dentist", categoryId: "c1", priority: "High", quarter: "2027-Q2", dueOn: null, status: "open", doneOn: null, reason: "Busy month", meetingId: "m1", recordedAt: T(3) },
  ] };
  const vision: TrajectoryItem = { id: "v", kind: "vision", categoryId: null, stage: null, createdAt: T(0), versions: [
    { ...stamp("vv1", "2026-12-31T00:00:00.000Z"), text: "A quiet house", position: 0 },
    { ...stamp("vv2", T(4)), text: "A quiet house by the sea", position: 0, reason: "Clearer now" },
  ] };

  it("lists each change in words, with its date and reason, oldest first", () => {
    const lines = describeChanges({ categories: [health], goals: [run], signals: [], tasks: [task], trajectory: [vision] }, "2027-01-02T00:00:00.000Z", "2027-03-24T00:00:00.000Z");
    const weekly = (times: string) => shared("styles.frequency", { times, per: "week" });
    expect(lines).toEqual([
      `${t("report.changed", { name: "Body", on: "12 Feb", parts: [t("report.renamed", { name: "Health" }), t("report.from-to", { before: "Important", after: "Core" })].join("; ") })}: It matters more`,
      `${t("report.changed", { name: "Reading", on: "12 Feb", parts: [t("report.from-to", { before: weekly(shared("styles.times", { count: 3 })), after: weekly(shared("styles.twice")) }), t("report.elevated-on")].join("; ") })}: new job`,
      `${t("report.task-carried", { title: "Book the dentist", quarter: "Q2 2027" })}: Busy month`,
      `${t("report.trajectory-changed", { what: t("report.your-vision"), text: "A quiet house by the sea" })}: Clearer now`,
    ]);
  });

  it("leaves out what came before the last meeting", () => {
    expect(describeChanges({ categories: [health], goals: [run], signals: [], tasks: [task], trajectory: [vision] }, T(5), "2027-03-24T00:00:00.000Z")).toEqual([]);
  });
});
