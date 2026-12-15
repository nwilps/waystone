import { describe, expect, it } from "vitest";
import type { Category, CheckIn, Goal, Signal, SignalRating, Task, TrajectoryItem } from "../../../app/src/data/types.ts";
import { buildRecord, logChar, recordConfig, ruler, type RecordInput } from "../../../app/src/logic/full-record.ts";

/*
 * The full record (ADR-0032, docs/report-record.md): a fixed layout, so its
 * lines are checked as they are. Its labels are a file format, not the
 * interface's words. Invented example data only.
 */
const at = (day: string, time = "10:00") => `${day}T${time}:00.000Z`;
const v = (id: string, day: string, extra: object = {}) => ({ id, effectiveOn: day, recordedAt: at(day), retired: false, ...extra });

const garden: Category = { id: "c1", createdAt: at("2027-01-01"), versions: [
  { ...v("cv1", "2027-01-01"), name: "Garden", level: "Light", tasksPriority: "Medium" },
  { ...v("cv2", "2027-02-10"), name: "Garden", level: "Important", tasksPriority: "Medium", reason: "Spring is coming" },
] };
const studio: Category = { id: "c2", createdAt: at("2027-01-01"), versions: [{ ...v("cv3", "2027-01-01"), name: "Studio", level: "Core", tasksPriority: "High" }] };
const weeding: Goal = { id: "g1", createdAt: at("2027-01-01"), versions: [
  { ...v("gv1", "2027-01-01"), categoryId: "c1", name: "Weeding", priority: "Medium", elevated: false, style: "frequency", config: { style: "frequency", per: "week", times: 3 } },
  { ...v("gv2", "2027-01-11"), categoryId: "c1", name: "Weeding", priority: "Medium", elevated: false, style: "frequency", config: { style: "frequency", per: "week", times: 2 }, reason: "Frost" },
] };
const pottery: Goal = { id: "g2", createdAt: at("2027-01-06"), versions: [
  { ...v("gv3", "2027-01-06"), categoryId: "c2", name: "Pottery", priority: "High", elevated: true, style: "qualitative", config: { style: "qualitative", kind: "concrete", target: { amount: 90, per: "session" }, sessionsPerWeek: 2, unit: "min" } },
  { ...v("gv4", "2027-01-12"), categoryId: "c2", name: "Pottery", priority: "High", elevated: true, style: "qualitative", retired: true, config: { style: "qualitative", kind: "concrete", target: { amount: 90, per: "session" }, sessionsPerWeek: 2, unit: "min" }, reason: "Kiln broke" },
] };
const calm: Goal = { id: "g3", createdAt: at("2027-01-01"), versions: [
  { ...v("gv5", "2027-01-01"), categoryId: "c2", name: "Calm at the wheel", priority: "Low", elevated: false, style: "rating", config: { style: "rating", cadence: "weekly", target: 7, start: 4 } },
] };
const mood: Signal = { id: "s1", createdAt: at("2027-01-01"), versions: [{ ...v("sv1", "2027-01-01"), name: "Mood" }] };
const shed: Task = { id: "t1", addedOn: "2027-01-02", plannedAt: null, createdAt: at("2027-01-02"), versions: [
  { id: "tv1", title: "Paint the shed", categoryId: "c1", priority: "Low", quarter: "2027-Q1", dueOn: "2027-03-01", status: "open", doneOn: null, reason: null, meetingId: null, recordedAt: at("2027-01-02") },
  { id: "tv2", title: "Paint the shed", categoryId: "c1", priority: "Low", quarter: "2027-Q2", dueOn: "2027-03-01", status: "open", doneOn: null, reason: "Too cold", meetingId: "m", recordedAt: at("2027-01-14") },
] };
const vision: TrajectoryItem = { id: "tr1", kind: "vision", categoryId: null, stage: null, createdAt: at("2026-12-30"), versions: [{ ...v("trv1", "2026-12-30"), text: "A house with a big garden", position: 0 }] };
const areaMark: TrajectoryItem = { id: "tr2", kind: "five-year", categoryId: "c1", stage: null, createdAt: at("2026-12-30"), versions: [{ ...v("trv2", "2026-12-30"), text: "An old area line", position: 0 }] };
const stone: TrajectoryItem = { id: "tr3", kind: "stepping-stone", categoryId: null, stage: "near", createdAt: at("2026-12-30"), versions: [{ ...v("trv3", "2026-12-30"), text: "Build raised beds", position: 0 }] };

const checkIn = (goalId: string, day: string, value: CheckIn["value"]): CheckIn => ({ id: `${goalId}-${day}`, goalId, day, value, loggedAt: at(day, "20:00") });
const checkIns: CheckIn[] = [
  checkIn("g1", "2027-01-04", { count: 1 }),
  checkIn("g1", "2027-01-05", { count: 0 }),
  checkIn("g1", "2027-01-07", { count: 12 }),
  checkIn("g2", "2027-01-06", { amount: 90 }),
  checkIn("g2", "2027-01-08", { amount: 0 }),
  checkIn("g3", "2027-01-10", { rating: 5 }),
  checkIn("g3", "2027-01-15", { rating: 6 }),
];
const ratings: SignalRating[] = [{ id: "r1", signalId: "s1", day: "2027-01-08", rating: 7, loggedAt: at("2027-01-08") }];

const input: RecordInput = {
  profile: { name: "Robin", birthday: "1988-09-03", faith: "faith", tradition: "christian" },
  meeting: { kind: "quarterly", label: "Q1 2027", periodStart: "2027-01-04", periodEnd: "2027-01-17", started: "2027-01-17 09:58", finished: "2027-01-17 11:02" },
  categories: [garden, studio],
  goals: [weeding, pottery, calm],
  signals: [mood],
  tasks: [shed],
  trajectory: [vision, areaMark, stone],
  focus: { quarter: "2027-Q2", categoryId: "c1" },
  felt: [
    { scope: "overall", categoryId: null, goalId: null, score: 66, note: null, enteredAt: at("2027-01-17") },
    { scope: "category", categoryId: "c1", goalId: null, score: 60, note: "Muddy month", enteredAt: at("2027-01-17") },
    { scope: "goal", categoryId: null, goalId: "g1", score: 55, note: null, enteredAt: at("2027-01-17") },
  ],
  tracked: {
    overall: 61.44,
    areas: [{ id: "c1", name: "Garden", tracked: 54.8, tasks: null, goals: [{ id: "g1", name: "Weeding", elevated: false, tracked: 100, actual: 125 }] }],
  },
  questions: ["growing", "rest"],
  nudges: [{ nudge: "a meal outdoors", position: 0 }],
  log: { span: { start: "2027-01-04", end: "2027-01-17" }, checkIns, ratings },
};

describe("the full record", () => {
  const record = buildRecord(input);
  const lines = record.split("\n");

  it("starts with the profile and the meeting", () => {
    expect(lines[0]).toBe("Robin · born 1988-09-03 · faith: faith (christian)");
    expect(lines[1]).toBe("Meeting: quarterly Q1 2027 · 2027-01-04 to 2027-01-17 · started 2027-01-17 09:58 · finished 11:02");
  });

  it("holds every area and goal with its dated history and reasons", () => {
    expect(record).toContain("\nAreas\n  Garden  Light → Important on 2027-02-10 (Spring is coming) · tasks medium · from 2027-01-01 · focus Q2 2027\n  Studio  Core · tasks high · from 2027-01-01\n");
    expect(record).toContain("  Weeding            Garden  3 a week → twice a week on 2027-01-11 (Frost) · medium · from 2027-01-01\n");
    expect(record).toContain("  Pottery            Studio  sessions of 90 min, 2 a week · high · elevated · from 2027-01-06 · stopped 2027-01-12 (Kiln broke)\n");
    expect(record).toContain("  Calm at the wheel  Studio  rated weekly, aiming for 7, started at 4 · low · from 2027-01-01\n");
    expect(record).toContain("\nSignals\n  Mood · from 2027-01-01\n");
    expect(record).toContain("\nTasks\n  Paint the shed  Garden  Q1 2027 → Q2 2027 on 2027-01-14 (Too cold) · low · open · due 2027-03-01 · added 2027-01-02\n");
  });

  it("holds the whole-life trajectory, and no area marks (ADR-0032)", () => {
    expect(record).toContain('\nTrajectory\n  30-year vision         "A house with a big garden" · from 2026-12-30\n  stone, now to 5 years  "Build raised beds" · from 2026-12-30\n');
    expect(record).not.toContain("An old area line");
  });

  it("holds the felt scores with their notes, the exact tracked ones, the questions and the nudges", () => {
    expect(record).toContain('\nFelt scores (entered 2027-01-17)\n  Overall 66 · Garden 60 "Muddy month"\n  Weeding 55\n');
    expect(record).toContain("\nTracked scores, exact\n  Overall 61.4 · Garden 54.8\n  Weeding 100.0 (raw 125.0)\n");
    expect(record).toContain('\nQuestions drawn: growing, rest\nMemory nudges: "a meal outdoors" (spot 1)\n');
  });

  it("ends with the daily log: a ruler, one line a goal, one character a day, the weekly ratings last", () => {
    const log = lines.slice(lines.findIndex((l) => l.startsWith("Daily log")));
    expect(log).toEqual([
      "Daily log, 4 Jan to 17 Jan. Number = logged, - = logged zero, · = nothing logged. Pottery in half-hours.",
      "                  J      |",
      "Weeding           1-·+··········",
      "Pottery             3·-···",
      "Calm at the wheel weekly 5 6",
      "Mood              weekly 7 ·",
    ]);
  });

  it("leaves the log out when nothing was tracked (the first meeting)", () => {
    expect(buildRecord({ ...input, log: null, tracked: null })).not.toContain("Daily log");
  });

  it("gives a yearly meeting one block of the log a quarter", () => {
    const yearly = buildRecord({ ...input, meeting: { ...input.meeting, kind: "yearly", label: "2027" }, log: { span: { start: "2027-01-04", end: "2027-05-02" }, checkIns, ratings } });
    expect(yearly).toMatch(/\nQ1 2027\n {18}J/);
    expect(yearly).toMatch(/\nQ2 2027\n/);
  });
});

describe("the record's pieces", () => {
  it("write a goal's settings in fixed words", () => {
    expect(recordConfig({ style: "frequency", per: "week", times: 1 })).toBe("once a week");
    expect(recordConfig({ style: "frequency", per: "month", times: 2 })).toBe("twice a month");
    expect(recordConfig({ style: "negative-frequency", per: "week", limit: 2 })).toBe("at most 2 a week");
    expect(recordConfig({ style: "negative-frequency", per: "day", limit: 0 })).toBe("none a day");
    expect(recordConfig({ style: "qualitative", kind: "vague", sessionsPerWeek: 3 })).toBe("3 sessions a week");
    expect(recordConfig({ style: "qualitative", kind: "concrete", target: { amount: 20, per: "week" }, sessions: { count: 4, per: "week", label: "rides" }, unit: "km" })).toBe("20 km a week, 4 rides a week");
  });

  it("write one character a day", () => {
    const freq = { style: "frequency", per: "week", times: 3 } as const;
    expect(logChar(null, { count: 2 })).toBe(" ");
    expect(logChar(freq, undefined)).toBe("·");
    expect(logChar(freq, { count: 0 })).toBe("-");
    expect(logChar(freq, { count: 4 })).toBe("4");
    expect(logChar(freq, { count: 10 })).toBe("+");
    expect(logChar({ style: "qualitative", kind: "vague", sessionsPerWeek: 2 }, { done: true })).toBe("1");
    expect(logChar({ style: "qualitative", kind: "vague", sessionsPerWeek: 2 }, { done: false })).toBe("-");
    expect(logChar({ style: "qualitative", kind: "concrete", target: { amount: 2, per: "session" }, sessionsPerWeek: 3, unit: "hours" }, { amount: 1.5 })).toBe("3");
    expect(logChar({ style: "rating", cadence: "daily", target: 7 }, { rating: 10 })).toBe("X");
  });

  it("mark a month's first day with its letter and each Monday with a bar", () => {
    expect(ruler(["2027-01-29", "2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02"])).toBe("J  F ");
    expect(ruler(["2027-03-27", "2027-03-28", "2027-03-29"])).toBe("M |");
  });
});
