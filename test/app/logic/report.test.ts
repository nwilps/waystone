import { describe, expect, it } from "vitest";
import type { Category, Goal, Task, TrajectoryItem } from "../../../app/src/data/types.ts";
import { buildReport, describeChanges, memoriesByYear, reportFileName, type ReportInput } from "../../../app/src/logic/report.ts";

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
        { name: "Handling conflict", target: "rated weekly, aiming for 6", priority: "Medium", elevated: false, growth: "You started at 4; lately you've been around 5." },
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
      "# A small stone: Q1 2027",
      "## Scores", "### By area", "### By goal",
      "## Reflection", "## Memories", "## Changes",
      "## The plan going forward", "### Q2 2027", "### The trajectory",
    ]);
    expect(md.split("\n")[2]).toBe("*Quarterly meeting · Wednesday 24 March 2027 · age 36 · took about an hour*");
  });

  it("sets felt beside tracked, with the gaps and overflow called out", () => {
    expect(md).toContain("| **Overall** | 70 | 61 | Close to how it felt. |");
    expect(md).toContain("| Health | 65 | 40 | 25 points below how it felt. |");
    expect(md).toContain("- Health, felt: Knee trouble");
    expect(md).toContain("| Sleep \\| rest | 90 | 100 | 10 points better than it felt. Over the top: 130.");
  });

  it("keeps the user's words, Memories, changes and the plan, and leaves out empty answers", () => {
    expect(md).toContain("**What went well?**\n\nThe new routine.\n\nMornings stuck.\n");
    expect(md).not.toContain("What did you skip?");
    expect(md).toContain("## Memories\n\n**From 2027**\n\n- Swimming in the lake\n\n## Changes");
    expect(md).toContain("- Run changed 5 Apr from 3 times a week to twice a week: knee");
    expect(md).toContain("The focus: **Health**.");
    expect(md).toContain("- Run: twice a week, high priority, Elevated");
    // A 1–10 goal's growth from where it started (ADR-0028).
    expect(md).toContain("- Handling conflict: rated weekly, aiming for 6, medium priority. You started at 4; lately you've been around 5.");
    expect(md).toContain("- [ ] Book the physio (due 20 Apr, carried forward)");
    expect(md).toContain("- [ ] Buy shoes (added 3 Feb)");
    expect(md).toContain("- **5-year mark:** still to come");
    expect(md).toContain("  - Learn to sail");
    expect(md.endsWith("\n")).toBe(true);
    expect(md).not.toMatch(/\n\n\n/);
  });

  it("shows an area with no goals as watched, in the scores and the plan, never as an error (ADR-0020)", () => {
    const withHome = buildReport({
      ...quarterly,
      scores: { ...quarterly.scores, areas: [...quarterly.scores.areas, { name: "Home", felt: 55, tracked: null, note: null, goals: [], watched: true }] },
    });
    expect(withHome).toContain("| Home | 55 | – | Watched, with no goals: nothing to track, and that's fine. |");
    expect(withHome).not.toContain("NaN");
    expect(withHome).not.toMatch(/\*\*Home\*\*\n\n\| Goal/);
    expect(md).toContain("**Work** (Important)\n\n- No goals yet: watching it this quarter.");
    // Every area only watched: the overall line says so.
    const allWatched = buildReport({ ...quarterly, scores: { overall: { felt: 60, tracked: null }, areas: [{ name: "Home", felt: 55, tracked: null, note: null, goals: [], watched: true }] } });
    expect(allWatched).toContain("| **Overall** | 60 | – | Every area was watched, with no goals: nothing to track yet. |");
    expect(allWatched).not.toContain("### By goal");
    expect(allWatched).not.toContain("NaN");
  });

  it("never shows the birth date", () => {
    expect(md).not.toMatch(/1990|04-12|12 April|April 12/);
  });

  it("has felt scores only at the first meeting, and is named for its stone", () => {
    const first = buildReport({ ...quarterly, kind: "yearly", first: true, label: "2026", date: "2026-12-31", changes: [] });
    expect(first.startsWith("# This year's stone: 2026\n\n*The first yearly meeting · Thursday 31 December 2026")).toBe(true);
    expect(first).toContain("| **Overall** | 70 | |");
    expect(first).toContain("| Health | 65 | Knee trouble |");
    expect(first).not.toContain("Tracked");
    expect(first).toContain("This is the first stone, so nothing has changed yet.");
    expect(reportFileName({ kind: "yearly", label: "2026", date: "2026-12-31" })).toBe("2026-12-31 Waystone, this year's stone (2026).md");
    expect(reportFileName(quarterly)).toBe("2027-03-24 Waystone, a small stone (Q1 2027).md");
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
    expect(md).toContain("## Memories\n\n**From 2026**\n\n- Painting the fence\n\n**From 2025**\n\n- A storm over the bay\n\n## Changes");
  });

  it("says so plainly when there are none, with no year", () => {
    const md = buildReport({ ...quarterly, memories: [] });
    expect(md).toContain("## Memories\n\nNone this time.\n\n## Changes");
    expect(md).not.toContain("**From ");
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
    expect(lines).toEqual([
      "Body changed 12 Feb: renamed to Health; from Important to Core: It matters more",
      "Reading changed 12 Feb: from 3 times a week to twice a week; marked Elevated: new job",
      "Carried the task Book the dentist forward to Q2 2027: Busy month",
      'Your 30-year vision changed: "A quiet house by the sea": Clearer now',
    ]);
  });

  it("leaves out what came before the last meeting", () => {
    expect(describeChanges({ categories: [health], goals: [run], signals: [], tasks: [task], trajectory: [vision] }, T(5), "2027-03-24T00:00:00.000Z")).toEqual([]);
  });
});
