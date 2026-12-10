import { describe, expect, it } from "vitest";
import { GOALS_PER_AREA, GOAL_QUESTIONS, NO_GOAL_YET, WATCHING, areaProgress, areaPrompt, goalCountWords, whatHundredMeans } from "../../../app/src/logic/guided-goals.ts";
import { STYLE_CHOICES } from "../../../app/src/logic/styles.ts";

describe("the guided goals (ADR-0018)", () => {
  it("open each area with a free-write and say where you are", () => {
    expect(areaPrompt("Health", 2027)).toBe("What would make 2027 a great year for Health?");
    expect(areaProgress(1, 5)).toBe("Area 2 of 5");
  });

  it("pick a style by a plain question, covering every goal style and tasks", () => {
    expect(GOAL_QUESTIONS.map((q) => q.question)).toEqual([
      "Something you do regularly?",
      "Something to do less of?",
      "A finish line you can measure?",
      "Hard to measure, judged by feel?",
      "A one-off job?",
    ]);
    const offered = GOAL_QUESTIONS.flatMap((q) => q.choices).sort();
    expect(offered).toEqual(STYLE_CHOICES.map((c) => c.key).filter((k) => k !== "signal").sort());
  });

  it("suggest one goal an area, without stopping more (ADR-0020)", () => {
    expect(GOALS_PER_AREA.suggested).toBe(1);
    expect(goalCountWords(0)).toBe("Pull one goal out of what you wrote, if one stands out. Or none yet: this area can simply be watched for a quarter.");
    expect(goalCountWords(1)).toBe("One is plenty to start. You can add more at any quarterly meeting.");
    expect(goalCountWords(2)).toMatch(/^That's 2\. You can keep them all/);
    expect(goalCountWords(5)).toMatch(/^That's 5\./);
  });

  it("let an area go with no goal, shown plainly as watched", () => {
    expect(NO_GOAL_YET).toBe("No goal here yet");
    expect(WATCHING).toBe("Watching this quarter");
    // None of the words for zero goals ask for one.
    expect(goalCountWords(0)).not.toMatch(/please|need|must|at least/i);
  });
});

describe("what scoring 100 means, for every style", () => {
  it("frequency", () => {
    expect(whatHundredMeans("Running", { config: { style: "frequency", per: "week", times: 3 } })).toBe("100 = Running 3 times a week, every week of the quarter.");
    expect(whatHundredMeans("Stretch", { config: { style: "frequency", per: "day", times: 1 } })).toBe("100 = Stretch once a day, every day of the quarter.");
    expect(whatHundredMeans("Call home", { config: { style: "frequency", per: "month", times: 2 } })).toBe("100 = Call home twice a month, every month of the quarter.");
  });

  it("negative frequency, with a limit and with none allowed", () => {
    expect(whatHundredMeans("Takeaway", { config: { style: "negative-frequency", per: "week", limit: 2 } })).toBe(
      "100 = Takeaway no more than twice a week, every week of the quarter. Twice the limit scores 0.",
    );
    expect(whatHundredMeans("doomscrolling", { config: { style: "negative-frequency", per: "day", limit: 0 } })).toBe(
      "100 = no doomscrolling at all, every day of the quarter. One slip in a day scores 0 for it.",
    );
    expect(whatHundredMeans("Late nights", { config: { style: "negative-frequency", per: "quarter", limit: 5 } })).toBe(
      "100 = Late nights no more than 5 times a quarter, across the quarter. Twice the limit scores 0.",
    );
  });

  it("concrete, in the user's unit, with the weekly amount it implies", () => {
    expect(whatHundredMeans("Writing", { config: { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessionsPerWeek: 3, unit: "words" } })).toBe(
      "100 = 500 words a session over 3 sessions a week, about 1,500 words a week, every week of the quarter.",
    );
    // ADR-0008's example: 100,000 words a year at 4 sessions a week is about 1,923 a week.
    expect(whatHundredMeans("Novel", { config: { style: "qualitative", kind: "concrete", target: { amount: 100000, per: "year" }, sessionsPerWeek: 4, unit: "words" } })).toBe(
      "100 = 100,000 words a year over 4 sessions a week, about 1,923 words a week, every week of the quarter.",
    );
    expect(whatHundredMeans("Pages", { config: { style: "qualitative", kind: "concrete", target: { amount: 20, per: "week" }, sessionsPerWeek: 1 } })).toBe(
      "100 = 20 a week over 1 session a week, every week of the quarter.",
    );
  });

  it("vague: every session, each rated 10", () => {
    expect(whatHundredMeans("Guitar practice", { config: { style: "qualitative", kind: "vague", sessionsPerWeek: 2 } })).toBe(
      "100 = 2 sessions a week of Guitar practice, every week of the quarter, each one rated 10 out of 10.",
    );
  });

  it("1 to 10: the target or more on average", () => {
    expect(whatHundredMeans("Calm", { config: { style: "rating", cadence: "daily", target: 7 } })).toBe(
      "100 = Calm rated 7 or more on average, rated every day of the quarter.",
    );
    expect(whatHundredMeans("Calm", { config: { style: "rating", cadence: "weekly", target: 8 } })).toBe(
      "100 = Calm rated 8 or more on average, rated every week of the quarter.",
    );
  });

  it("a one-off task: done on time", () => {
    expect(whatHundredMeans("Book the dentist", { task: { dueOn: "2027-02-12" } })).toBe("100 = Book the dentist done by Friday 12 February 2027. A few days late still earns 75.");
    expect(whatHundredMeans("Fix the gate", { task: { dueOn: null } })).toBe("100 = Fix the gate done by the end of the quarter. A few days late still earns 75.");
    expect(whatHundredMeans(" ", { config: { style: "frequency", per: "week", times: 3 } })).toBe("100 = it 3 times a week, every week of the quarter.");
  });
});
