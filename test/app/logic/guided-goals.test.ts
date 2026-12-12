import { describe, expect, it } from "vitest";
import { GOALS_PER_AREA, GOAL_CARDS, WATCHING, areaProgress, areaPrompt, cardDefaults, cardGoal, cardOf, goalCountWords, targetWords, whatHundredMeans } from "../../../app/src/logic/guided-goals.ts";
import { STYLE_CHOICES } from "../../../app/src/logic/styles.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";

// The words are Noah's (content/interface/onboarding.txt): expected text is built from them, never pinned.
const t = copyFrom("interface/onboarding.txt");

describe("the guided goals (ADR-0018, ADR-0026, ADR-0028)", () => {
  it("open each area with one small field, picturing it, and say where you are", () => {
    expect(areaPrompt("Health", 2027)).toBe("Picture the end of 2027. What is one thing that would tell you Health went well?");
    expect(areaProgress(1, 5)).toBe(t("common.area-progress", { number: 2, total: 5 }));
  });

  it("offer six goal cards, always in this order, each with a plain name and one example (ADR-0028)", () => {
    expect(GOAL_CARDS.map((c) => [c.key, c.choice, c.name, c.example])).toEqual(
      ([["often", "frequency"], ["less", "negative-frequency"], ["number", "concrete"], ["show-up", "vague"], ["rate", "rating"], ["done", "task"]] as const).map(([key, choice]) => [
        key, choice, t(`area-goals.card-${key}`), t(`area-goals.card-${key}-example`),
      ]),
    );
    for (const c of GOAL_CARDS) expect(c.name.trim() && c.example.trim(), c.key).not.toBe("");
    expect(new Set(GOAL_CARDS.map((c) => c.name)).size).toBe(GOAL_CARDS.length);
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
    expect(targetWords(4)).toBe(t("area-goals.rate-target", { target: 6 }));
    expect(targetWords(9)).toBe(t("area-goals.rate-target-top"));
    expect(targetWords(8)).toBe(t("area-goals.rate-target", { target: 10 }));
    expect(targetWords(null)).toBe(t("area-goals.rate-target-default", { target: 8 }));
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
    expect(goalCountWords(0)).toBe(t("goals.count-none"));
    expect(goalCountWords(1)).toBe(t("goals.count-one"));
    expect(goalCountWords(2)).toBe(t("goals.count-many", { count: 2 }));
    expect(goalCountWords(5)).toBe(t("goals.count-many", { count: 5 }));
    expect(new Set([0, 1, 2].map(goalCountWords)).size).toBe(3);
  });

  it("let an area go with no goal, shown plainly as watched", () => {
    expect(WATCHING).toBe(t("goals.watching"));
    // None of the words for zero goals ask for one.
    expect(goalCountWords(0)).not.toMatch(/please|need|must|at least/i);
  });
});

describe("what scoring 100 means, for every style", () => {
  const every = (per: string) => t("goals.every-per", { per });
  const times = (count: number) => t("goals.times-many", { count });

  it("frequency", () => {
    expect(whatHundredMeans("Running", { config: { style: "frequency", per: "week", times: 3 } })).toBe(t("goals.hundred-frequency", { what: "Running", times: times(3), per: "week", every: every("week") }));
    expect(whatHundredMeans("Stretch", { config: { style: "frequency", per: "day", times: 1 } })).toBe(t("goals.hundred-frequency", { what: "Stretch", times: t("goals.times-once"), per: "day", every: every("day") }));
    expect(whatHundredMeans("Call home", { config: { style: "frequency", per: "month", times: 2 } })).toBe(t("goals.hundred-frequency", { what: "Call home", times: t("goals.times-twice"), per: "month", every: every("month") }));
  });

  it("negative frequency, with a limit and with none allowed", () => {
    expect(whatHundredMeans("Takeaway", { config: { style: "negative-frequency", per: "week", limit: 2 } })).toBe(
      t("goals.hundred-no-more-than", { what: "Takeaway", times: t("goals.times-twice"), per: "week", every: every("week") }),
    );
    expect(whatHundredMeans("doomscrolling", { config: { style: "negative-frequency", per: "day", limit: 0 } })).toBe(
      t("goals.hundred-none-at-all", { what: "doomscrolling", every: every("day"), per: "day" }),
    );
    expect(whatHundredMeans("Late nights", { config: { style: "negative-frequency", per: "quarter", limit: 5 } })).toBe(
      t("goals.hundred-no-more-than", { what: "Late nights", times: times(5), per: "quarter", every: t("goals.every-quarter") }),
    );
  });

  it("concrete, in the user's unit, with the weekly amount it implies", () => {
    expect(whatHundredMeans("Writing", { config: { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessionsPerWeek: 3, unit: "words" } })).toBe(
      t("goals.hundred-concrete", { target: t("goals.amount-a", { amount: "500 words", per: "session" }), sessions: t("goals.sessions-many", { count: 3 }), weekly: `, ${t("goals.about-weekly", { amount: "1,500 words" })}` }),
    );
    // ADR-0008's example: 100,000 words a year at 4 sessions a week is about 1,923 a week.
    expect(whatHundredMeans("Novel", { config: { style: "qualitative", kind: "concrete", target: { amount: 100000, per: "year" }, sessionsPerWeek: 4, unit: "words" } })).toBe(
      t("goals.hundred-concrete", { target: t("goals.amount-a", { amount: "100,000 words", per: "year" }), sessions: t("goals.sessions-many", { count: 4 }), weekly: `, ${t("goals.about-weekly", { amount: "1,923 words" })}` }),
    );
    expect(whatHundredMeans("Pages", { config: { style: "qualitative", kind: "concrete", target: { amount: 20, per: "week" }, sessionsPerWeek: 1 } })).toBe(
      t("goals.hundred-concrete", { target: t("goals.amount-a", { amount: "20", per: "week" }), sessions: t("goals.sessions-one", { count: 1 }), weekly: "" }),
    );
  });

  it("vague: every session, each rated 10", () => {
    expect(whatHundredMeans("Guitar practice", { config: { style: "qualitative", kind: "vague", sessionsPerWeek: 2 } })).toBe(
      t("goals.hundred-vague", { sessions: t("goals.sessions-many", { count: 2 }), what: "Guitar practice" }),
    );
  });

  it("1 to 10: the target or more on average", () => {
    expect(whatHundredMeans("Calm", { config: { style: "rating", cadence: "daily", target: 7 } })).toBe(t("goals.hundred-rating", { what: "Calm", target: 7, cadence: "day" }));
    expect(whatHundredMeans("Calm", { config: { style: "rating", cadence: "weekly", target: 8 } })).toBe(t("goals.hundred-rating", { what: "Calm", target: 8, cadence: "week" }));
  });

  it("a one-off task: done on time", () => {
    expect(whatHundredMeans("Book the dentist", { task: { dueOn: "2027-02-12" } })).toBe(t("goals.hundred-task", { what: "Book the dentist", by: "Friday 12 February 2027" }));
    expect(whatHundredMeans("Fix the gate", { task: { dueOn: null } })).toBe(t("goals.hundred-task", { what: "Fix the gate", by: t("goals.hundred-quarter-end") }));
    expect(whatHundredMeans(" ", { config: { style: "frequency", per: "week", times: 3 } })).toBe(t("goals.hundred-frequency", { what: t("goals.hundred-it"), times: times(3), per: "week", every: every("week") }));
  });
});
