import { describe, expect, it } from "vitest";
import { GOALS_PER_AREA, GOAL_CARDS, WATCHING, areaProgress, areaPrompt, cardDefaults, cardGoal, cardOf, goalCountWords, targetWords, whatHundredMeans } from "../../../app/src/logic/guided-goals.ts";
import { STYLE_CHOICES } from "../../../app/src/logic/styles.ts";

describe("the guided goals (ADR-0018, ADR-0026, ADR-0028)", () => {
  it("open each area with one small field, picturing it, and say where you are", () => {
    expect(areaPrompt("Health", 2027)).toBe("Picture the end of 2027. What is one thing that would tell you Health went well?");
    expect(areaProgress(1, 5)).toBe("Area 2 of 5");
  });

  it("offer six goal cards, always in this order, each with a plain name and one example (ADR-0028)", () => {
    expect(GOAL_CARDS.map((c) => [c.key, c.choice, c.name, c.example])).toEqual([
      ["often", "frequency", "Do it often", "Gym 3 times a week"],
      ["less", "negative-frequency", "Do it less", "No more than 2 takeout meals a week"],
      ["number", "concrete", "Hit a number", "500 words a session, 4 days a week"],
      ["show-up", "vague", "Show up, then rate it", "Guitar 3 times a week, rating how each session felt"],
      ["rate", "rating", "Rate how I did", "How well I handled conflict this week"],
      ["done", "task", "Just get it done", "Renew my passport"],
    ]);
    // Every style but Signals, which are offered at the first check-in, has its card.
    expect(GOAL_CARDS.map((c) => c.choice).sort()).toEqual(STYLE_CHOICES.map((c) => c.key).filter((k) => k !== "signal").sort());
    // No card's words name a tracking style, or sound like a Signal.
    for (const c of GOAL_CARDS) expect(`${c.name} ${c.example}`).not.toMatch(/frequency|qualitative|concrete|vague|calm|mood|energy/i);
  });

  it("start each card's blanks with sensible defaults: Gym [3] times a [week]", () => {
    expect(cardGoal("often", cardDefaults("often"))).toEqual({ config: { style: "frequency", times: 3, per: "week" } });
    expect(cardGoal("less", cardDefaults("less"))).toEqual({ config: { style: "negative-frequency", limit: 2, per: "week" } });
    expect(cardGoal("number", cardDefaults("number"))).toEqual({ config: { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessionsPerWeek: 4, unit: "words" } });
    expect(cardGoal("show-up", cardDefaults("show-up"))).toEqual({ config: { style: "qualitative", kind: "vague", sessionsPerWeek: 3 } });
    expect(cardGoal("rate", cardDefaults("rate"))).toEqual({ config: { style: "rating", cadence: "weekly", target: 8 } });
    expect(cardGoal("done", cardDefaults("done"))).toEqual({ task: { dueOn: null } });
  });

  it("correct out-of-range blanks quietly", () => {
    const often = cardDefaults("often");
    expect(cardGoal("often", { ...often, count: 2.6, per: "fortnight" })).toEqual({ config: { style: "frequency", times: 3, per: "week" } });
    expect(cardGoal("often", { ...often, count: -4 })).toEqual({ config: { style: "frequency", times: 1, per: "week" } });
    expect(cardGoal("less", { ...cardDefaults("less"), count: -1, per: "quarter" })).toEqual({ config: { style: "negative-frequency", limit: 0, per: "quarter" } });
    expect(cardGoal("show-up", { ...cardDefaults("show-up"), count: 12 })).toEqual({ config: { style: "qualitative", kind: "vague", sessionsPerWeek: 7 } });
    expect(cardGoal("number", { ...cardDefaults("number"), unit: "  ", sessions: Number.NaN })).toEqual({ config: { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessionsPerWeek: 3 } });
    expect(cardGoal("rate", { ...cardDefaults("rate"), cadence: "daily", start: 13 })).toEqual({ config: { style: "rating", cadence: "daily", target: 10, start: 10 } });
  });

  it("give a rating card's target from where the user puts themselves now", () => {
    expect(cardGoal("rate", { ...cardDefaults("rate"), start: 4 })).toEqual({ config: { style: "rating", cadence: "weekly", target: 6, start: 4 } });
    expect(targetWords(4)).toBe("Your target: 6 out of 10, two above where you are now.");
    expect(targetWords(9)).toBe("Your target: 10 out of 10.");
    expect(targetWords(8)).toBe("Your target: 10 out of 10, two above where you are now.");
    expect(targetWords(null)).toBe("Your target: 8 out of 10. You can change it at any quarterly meeting.");
  });

  it("read a saved goal back into its card, to change it in place", () => {
    for (const key of GOAL_CARDS.map((c) => c.key)) {
      const made = cardGoal(key, cardDefaults(key));
      const back = cardOf(made);
      expect(back.key).toBe(key);
      expect(cardGoal(back.key, back.values)).toEqual(made);
    }
    expect(cardOf({ config: { style: "rating", cadence: "daily", target: 7, start: 5 } }).values.start).toBe(5);
    expect(cardOf({ task: { dueOn: "2027-03-01" } }).values.dueOn).toBe("2027-03-01");
  });

  it("suggest one goal an area, without stopping more (ADR-0020)", () => {
    expect(GOALS_PER_AREA.suggested).toBe(1);
    expect(goalCountWords(0)).toBe("One goal is plenty, if one stands out. Or none yet: this area can simply be watched for a quarter.");
    expect(goalCountWords(1)).toBe("One is plenty to start. You can add more at any quarterly meeting.");
    expect(goalCountWords(2)).toMatch(/^That's 2\. You can keep them all/);
    expect(goalCountWords(5)).toMatch(/^That's 5\./);
  });

  it("let an area go with no goal, shown plainly as watched", () => {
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
