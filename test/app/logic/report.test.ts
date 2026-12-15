import { describe, expect, it } from "vitest";
import type { Category, Goal, Task, TrajectoryItem } from "../../../app/src/data/types.ts";
import { longDate } from "../../../app/src/logic/dates-format.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { buildReport, buildReportParts, changeBlock, describeChanges, memoriesByYear, reportFileName, type ReportChange, type ReportInput } from "../../../app/src/logic/report.ts";
import { goalSuggestions } from "../../../app/src/logic/report-suggestions.ts";

/*
 * The report's words are Noah's (content/interface/meetings.txt, and the
 * shared pieces in shared.txt): expected text is built from them, never
 * pinned. What the code adds is checked as it is: the Markdown, the tables,
 * the numbers, the dates and the user's own words. The layout is the master
 * sample's (ADR-0032).
 */
const t = copyFrom("interface/meetings.txt");
const shared = copyFrom("interface/shared.txt");
const OVERALL = `**${t("report.overall")}**`;
const MEMORIES = `## ${t("report.memories")}`;
const fromYear = (year: number) => `**${t("report.memories-year", { year })}**`;
const growth = shared("rating.growth", { start: 4, lately: 5 });
const weekly = (count: number) => shared("styles.frequency", { times: count === 2 ? shared("styles.twice") : shared("styles.times", { count }), per: "week" });

const change = (over: Partial<ReportChange> & Pick<ReportChange, "kind" | "name">): ReportChange => ({ at: "2027-02-10T10:00:00.000Z", on: "2027-02-10", area: null, details: [], reason: null, inMeeting: false, ...over });

// Invented example data. The birthday behind `age` is 1990-04-12; it must never appear above the full record.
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
        { name: "Sleep | rest", felt: 90, tracked: 100, overflow: 130, retarget: { direction: "up", target: weekly(4) } },
      ] },
      { name: "Work", felt: 70, tracked: 72, note: null, goals: [{ name: "Focus blocks", felt: 50, tracked: 39, overflow: null }] },
    ],
  },
  trajectory: { vision: "A quiet house by the sea", tenYear: "Own a small boat", fiveYear: null, stones: ["Learn to sail"], farStones: ["Cross the bay"] },
  answers: [
    { prompt: "What did the garden teach you?", answer: "Patience.\n\nAnd mulch." },
    { prompt: "What did you skip?", answer: "  " },
  ],
  memories: [{ text: "Swimming in the lake", year: 2027 }],
  changes: [
    change({ kind: "goal-changed", name: "Run", area: "Health", details: [{ label: "cadence", before: weekly(3), after: weekly(2) }], reason: "knee" }),
    change({ kind: "area-added", name: "Garden", details: [{ label: "level", before: null, after: "Light" }] }),
    change({ kind: "task-dropped", name: "Paint the shed", area: "Garden", at: "2027-03-24T10:00:00.000Z", on: "2027-03-24", inMeeting: true }),
  ],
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
  },
  record: null,
};

describe("a report", () => {
  const md = buildReport(quarterly);

  it("follows the master layout, top to bottom, with a --- line between every section", () => {
    const headings = md.split("\n").filter((l) => l.startsWith("#"));
    expect(headings).toEqual([
      `# ${t("report.title-quarterly", { label: "Q1 2027" })}`,
      `## ${t("report.overall-score")}`,
      `## ${t("report.trajectory")}`,
      `## ${t("report.areas-goals")}`, "### Health", "### Work",
      `## ${t("report.reflection")}`, `## ${t("report.memories")}`,
      `## ${t("report.changes")}`, `### ${t("report.during-quarter")}`, `### ${t("report.in-meeting")}`,
      `## ${t("report.plan")}`, "### Q2 2027",
    ]);
    const header = [t("report.kind-quarterly"), longDate("2027-03-24"), t("report.age", { age: 36 }), t("report.took", { duration: shared("time.an-hour") })];
    expect(md.split("\n")[2]).toBe(`*${header.join(" · ")}*`);
    // Every section after the header starts after a rule.
    expect(md.split("\n\n---\n\n")).toHaveLength(8);
    expect(md.endsWith("\n")).toBe(true);
    expect(md).not.toMatch(/\n\n\n/);
  });

  it("puts the overall score in its own small table, the gap tracked minus felt", () => {
    expect(md).toContain(`| | ${t("report.col-felt")} | ${t("report.col-tracked")} | ${t("report.col-gap")} |\n|---|---:|---:|---:|\n| ${OVERALL} | **70** | **61** | **−9** |`);
  });

  it("writes the trajectory in time order, each set of stones under the mark it leads to", () => {
    const trajectory = md.slice(md.indexOf(`## ${t("report.trajectory")}`), md.indexOf(`## ${t("report.areas-goals")}`));
    expect(trajectory).toBe(
      [
        `## ${t("report.trajectory")}`,
        "",
        `**${t("report.five-year")}**  `,
        `*${t("report.still-to-come")}*`,
        "",
        `> **${t("report.stones-near")}**`,
        ">",
        "> - *Learn to sail*",
        "",
        `**${t("report.ten-year")}**  `,
        '*"Own a small boat"*',
        "",
        `> **${t("report.stones-far")}**`,
        ">",
        "> - *Cross the bay*",
        "",
        `**${t("report.vision")}**  `,
        '*"A quiet house by the sea"*',
        "",
        "---",
        "",
        "",
      ].join("\n"),
    );
  });

  it("gives each area a table, its row in bold and its goals beneath, with suggestions only for real signals", () => {
    const head = `| | ${t("report.col-felt")} | ${t("report.col-tracked")} | ${t("report.col-gap")} | ${t("report.col-suggestions")} |\n|---|---:|---:|---:|---|`;
    const health = goalSuggestions({ felt: 60, tracked: 30 }).join(" ");
    const sleep = goalSuggestions({ felt: 90, tracked: 100, overflow: 130, retarget: { direction: "up", target: weekly(4) } }).join(" ");
    expect(md).toContain(
      `### Health\n\n${head}\n| **Health** | **65** | **40** | **−25** | ${t("suggest.felt-well-above")} |\n| Run | 60 | 30 | −30 | ${health} |\n| Sleep \\| rest | 90 | 100 | +10 | ${sleep} |\n\n*${t("report.felt-note", { note: "Knee trouble" })}*`,
    );
    expect(sleep).toBe(`${t("suggest.over-target", { actual: 130 })} ${t("suggest.raised", { target: weekly(4) })} ${t("suggest.felt-below")}`);
    // One goal: its row alone carries the suggestion, not the area's.
    expect(md).toContain(`| **Work** | **70** | **72** | **+2** |  |\n| Focus blocks | 50 | 39 | −11 | ${goalSuggestions({ felt: 50, tracked: 39 }).join(" ")} |`);
  });

  it("quotes each answer under its bold question, in italics, the quotes at the very start and end; empty answers left out", () => {
    expect(md).toContain('**What did the garden teach you?**\n\n> *"Patience.*\n>\n> *And mulch."*\n');
    expect(md).not.toContain("What did you skip?");
  });

  it("gives each memory its own quote block, under its year", () => {
    expect(md).toContain(`${MEMORIES}\n\n${fromYear(2027)}\n\n> Swimming in the lake\n\n---`);
  });

  it("splits the changes into during the quarter and in this meeting, each its own quote block", () => {
    const during = md.slice(md.indexOf(`### ${t("report.during-quarter")}`), md.indexOf(`### ${t("report.in-meeting")}`));
    expect(during).toContain(
      `> **${t("report.change-goal-changed", { on: "Feb. 10th" })}** Run (Health)\n>\n> - **${t("report.detail-cadence")}** ${weekly(3)} → ${weekly(2)}\n> - *"knee"*\n`,
    );
    // No reason, no reason bullet.
    expect(during).toContain(`> **${t("report.change-area-added", { on: "Feb. 10th" })}** Garden\n>\n> - **${t("report.detail-level")}** Light\n\n`);
    expect(md).toContain(`### ${t("report.in-meeting")}\n\n> **${t("report.change-task-dropped", { on: "Mar. 24th" })}** Paint the shed (Garden)\n\n---`);
    expect(changeBlock(change({ kind: "vision-changed", name: "By the sea", quoted: true }))).toEqual([`> **${t("report.change-vision-changed", { on: "Feb. 10th" })}** *"By the sea"*`, ""]);
  });

  it("keeps the plan going forward as it was", () => {
    expect(md).toContain(t("report.focus", { focus: "**Health**" }));
    expect(md).toContain(`- ${t("report.goal", { name: "Run", target: "twice a week", priority: "high" })}${t("report.elevated")}\n`);
    // A 1–10 goal's growth from where it started (ADR-0028).
    expect(md).toContain(`- ${t("report.goal", { name: "Handling conflict", target: "rated weekly, aiming for 6", priority: "medium" })}. ${growth}\n`);
    expect(md).toContain(`- [ ] Book the physio (${t("report.due", { date: "20 Apr" })}, ${t("report.carried")})`);
    expect(md).toContain(`- [ ] Buy shoes (${t("report.added", { date: "3 Feb" })})`);
    expect(md).toContain(`**Work** (Important)\n\n- ${t("report.watching")}`);
  });

  it("shows an area with no goals as watched: no tracked score, no gap, never an error (ADR-0020)", () => {
    const withHome = buildReport({
      ...quarterly,
      scores: { ...quarterly.scores, areas: [...quarterly.scores.areas, { name: "Home", felt: 55, tracked: null, note: null, goals: [], watched: true }] },
    });
    expect(withHome).toContain("| **Home** | **55** | **–** |  |  |");
    expect(withHome).not.toContain("NaN");
  });

  it("never says a small gap is close to how it felt: a small gap says nothing", () => {
    expect(md).not.toContain(t("reveal.close"));
    expect(goalSuggestions({ felt: 60, tracked: 65 })).toEqual([]);
  });

  it("never shows the birth date", () => {
    expect(md).not.toMatch(/1990|04-12|12 April|April 12/);
  });

  it("has felt scores only at the first meeting, in the same style, and is named for its stone", () => {
    const first = buildReport({ ...quarterly, kind: "yearly", first: true, label: "2026", date: "2026-12-31", changes: [] });
    expect(first.startsWith(`# ${t("report.title-yearly", { label: "2026" })}\n\n*${t("report.kind-first")} · ${longDate("2026-12-31")}`)).toBe(true);
    expect(first).toContain(`${t("report.felt-only")}\n\n| | ${t("report.col-felt")} |\n|---|---:|\n| ${OVERALL} | **70** |`);
    expect(first).toContain(`### Health\n\n| | ${t("report.col-felt")} |\n|---|---:|\n| **Health** | **65** |\n\n*${t("report.felt-note", { note: "Knee trouble" })}*`);
    expect(first).not.toContain(`| ${t("report.col-tracked")} |`);
    expect(first).toContain(t("report.first-changes"));
    expect(reportFileName({ kind: "yearly", label: "2026", date: "2026-12-31" })).toBe(`${t("report.file-yearly", { date: "2026-12-31", label: "2026" })}.md`);
    expect(reportFileName(quarterly)).toBe(`${t("report.file-quarterly", { date: "2027-03-24", label: "Q1 2027" })}.md`);
  });

  it("calls a yearly report's earlier changes the year's", () => {
    const yearly = buildReport({ ...quarterly, kind: "yearly", label: "2027" });
    expect(yearly).toContain(`### ${t("report.during-year")}`);
    expect(yearly).not.toContain(`### ${t("report.during-quarter")}`);
  });

  it("ends with the full record in its file, but not in what the meeting's last slide shows", () => {
    const withRecord: ReportInput = {
      ...quarterly,
      record: {
        profile: { name: "Robin", birthday: "1990-04-12", faith: "none", tradition: null },
        meeting: { kind: "quarterly", label: "Q1 2027", periodStart: "2027-01-04", periodEnd: "2027-03-24", started: "2027-03-24 09:58", finished: "2027-03-24 11:02" },
        categories: [], goals: [], signals: [], tasks: [], trajectory: [], focus: null, felt: [], tracked: null, questions: [], nudges: [], log: null,
      },
    };
    const { body, record } = buildReportParts(withRecord);
    expect(body).toBe(buildReport(quarterly));
    expect(record.startsWith(`\n---\n\n## ${t("report.full-record")}\n\n\`\`\`text\nRobin · born 1990-04-12 · faith: none\n`)).toBe(true);
    expect(record.endsWith("\n```\n")).toBe(true);
    expect(buildReport(withRecord)).toBe(body + record);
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
    expect(md).toContain(`${MEMORIES}\n\n${fromYear(2026)}\n\n> Painting the fence\n\n${fromYear(2025)}\n\n> A storm over the bay\n\n---`);
  });

  it("says so plainly when there are none, with no year", () => {
    const md = buildReport({ ...quarterly, memories: [] });
    expect(md).toContain(`${MEMORIES}\n\n${t("report.no-memories")}\n\n---`);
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
  const areaVision: TrajectoryItem = { id: "av", kind: "vision", categoryId: "c1", stage: null, createdAt: T(0), versions: [{ ...stamp("av1", T(4)), text: "Strong at seventy", position: 0 }] };
  const stone: TrajectoryItem = { id: "s", kind: "stepping-stone", categoryId: null, stage: "far", createdAt: T(0), versions: [{ ...stamp("sv1", T(6)), text: "Cross the bay", position: 0 }] };
  const sources = { categories: [health], goals: [run], signals: [], tasks: [task], trajectory: [vision, areaVision, stone] };

  it("lists each change with its details and reason, oldest first, split at the meeting's start", () => {
    const changes = describeChanges(sources, "2027-01-02T00:00:00.000Z", "2027-03-24T00:00:00.000Z", T(3));
    expect(changes.map((c) => [c.kind, c.name, c.area, c.details, c.reason, c.inMeeting])).toEqual([
      ["area-changed", "Health", null, [{ label: "name", before: "Body", after: "Health" }, { label: "level", before: "Important", after: "Core" }], "It matters more", false],
      ["goal-changed", "Reading", "Health", [{ label: "cadence", before: weekly(3), after: weekly(2) }, { label: "elevated", before: t("report.no"), after: t("report.yes") }], "new job", false],
      ["task-carried", "Book the dentist", "Health", [{ label: "to", before: null, after: "Q2 2027" }], "Busy month", true],
      ["vision-changed", "A quiet house by the sea", null, [], "Clearer now", true],
      ["stone-added", "Cross the bay", null, [{ label: "stage", before: null, after: t("report.stage-far") }], null, true],
    ]);
    expect(changes.find((c) => c.kind === "vision-changed")!.quoted).toBe(true);
    expect(changes.every((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.on))).toBe(true);
  });

  it("leaves out area marks: they are no longer part of the design (ADR-0032)", () => {
    expect(describeChanges(sources, "2027-01-02T00:00:00.000Z", "2027-03-24T00:00:00.000Z").some((c) => c.name === "Strong at seventy")).toBe(false);
  });

  it("leaves out what came before the last meeting", () => {
    expect(describeChanges(sources, T(6), "2027-03-24T00:00:00.000Z")).toEqual([]);
  });
});
