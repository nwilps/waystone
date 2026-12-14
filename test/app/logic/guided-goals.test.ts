import { describe, expect, it } from "vitest";
import { GOAL_CARDS, MOST_SESSIONS, RATING_START, WATCHING, areaProgress, cardDefaults, cardGoal, cardOf, whatHundredMeans } from "../../../app/src/logic/guided-goals.ts";
import { STYLE_CHOICES } from "../../../app/src/logic/styles.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";

// The words are Noah's (content/interface/onboarding.txt): expected text is built from them, never pinned.
const t = copyFrom("interface/onboarding.txt");

describe("the guided goals (ADR-0018, ADR-0026, ADR-0028)", () => {
  it("say which area of how many", () => {
    expect(areaProgress(1, 5)).toBe(t("common.area-progress", { number: 2, total: 5 }));
  });

  it("offer six goal cards, always in this order, each with a plain name (ADR-0028)", () => {
    expect(GOAL_CARDS.map((c) => [c.key, c.choice, c.name])).toEqual(
      ([["often", "frequency"], ["less", "negative-frequency"], ["number", "concrete"], ["show-up", "vague"], ["rate", "rating"], ["done", "task"]] as const).map(([key, choice]) => [key, choice, t(`area-goals.card-${key}`)]),
    );
    for (const c of GOAL_CARDS) expect(c.name.trim(), c.key).not.toBe("");
    expect(new Set(GOAL_CARDS.map((c) => c.name)).size).toBe(GOAL_CARDS.length);
    // Every style but Signals, which are offered at the first check-in, has its card.
    expect(GOAL_CARDS.map((c) => c.choice).sort()).toEqual(STYLE_CHOICES.map((c) => c.key).filter((k) => k !== "signal").sort());
    // No card's words name a tracking style, or sound like a Signal.
    for (const c of GOAL_CARDS) expect(c.name).not.toMatch(/frequency|qualitative|concrete|vague|calm|mood|energy/i);
  });

  it("start each card's blanks with sensible defaults: Gym [3] times a [week]", () => {
    expect(cardGoal("often", cardDefaults("often"))).toEqual({ config: { style: "frequency", times: 3, per: "week" } });
    expect(cardGoal("less", cardDefaults("less"))).toEqual({ config: { style: "negative-frequency", limit: 2, per: "week" } });
    expect(cardGoal("number", cardDefaults("number"))).toEqual({
      config: { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessions: { count: 4, per: "week", label: t("area-goals.number-sessions-default") }, unit: "words" },
    });
    expect(cardGoal("show-up", cardDefaults("show-up"))).toEqual({ config: { style: "qualitative", kind: "vague", sessionsPerWeek: 3 } });
    // The slider starts at 6, so the target is 8 (ADR-0028, 2026-12-14).
    expect(RATING_START).toBe(6);
    expect(cardGoal("rate", cardDefaults("rate"))).toEqual({ config: { style: "rating", cadence: "weekly", target: 8, start: 6 } });
    expect(cardGoal("done", cardDefaults("done"))).toEqual({ task: { dueOn: null } });
  });

  it("count often in a day, week, month or quarter", () => {
    expect(cardGoal("often", { ...cardDefaults("often"), count: 5, per: "quarter" })).toEqual({ config: { style: "frequency", times: 5, per: "quarter" } });
  });

  it("hit a number per session, with sessions a day, week, month or quarter, called what the user calls them", () => {
    const runs = cardGoal("number", { ...cardDefaults("number"), count: 5, unit: "miles", per: "session", sessions: 6, sessionsPer: "month", sessionsLabel: " runs " });
    expect(runs).toEqual({ config: { style: "qualitative", kind: "concrete", target: { amount: 5, per: "session" }, sessions: { count: 6, per: "month", label: "runs" }, unit: "miles" } });
    // No name for a session is fine: the words fall back on their own.
    const unnamed = cardGoal("number", { ...cardDefaults("number"), sessionsLabel: "" });
    expect("config" in unnamed && unnamed.config.style === "qualitative" && unnamed.config.kind === "concrete" && unnamed.config.sessions).toEqual({ count: 4, per: "week" });
  });

  it("hit a number as a total for a period: no sessions asked", () => {
    for (const per of ["day", "week", "month", "quarter"] as const) {
      expect(cardGoal("number", { ...cardDefaults("number"), count: 500, unit: "dollars", per, sessions: 9, sessionsPer: "day" })).toEqual({
        config: { style: "qualitative", kind: "concrete", target: { amount: 500, per }, unit: "dollars" },
      });
    }
  });

  it("rate daily, weekly or monthly", () => {
    for (const cadence of ["daily", "weekly", "monthly"] as const) {
      expect(cardGoal("rate", { ...cardDefaults("rate"), cadence })).toMatchObject({ config: { style: "rating", cadence } });
    }
  });

  it("correct out-of-range blanks quietly", () => {
    const often = cardDefaults("often");
    expect(cardGoal("often", { ...often, count: 2.6, per: "fortnight" })).toEqual({ config: { style: "frequency", times: 3, per: "week" } });
    expect(cardGoal("often", { ...often, count: -4 })).toEqual({ config: { style: "frequency", times: 1, per: "week" } });
    expect(cardGoal("less", { ...cardDefaults("less"), count: -1, per: "quarter" })).toEqual({ config: { style: "negative-frequency", limit: 0, per: "quarter" } });
    expect(cardGoal("show-up", { ...cardDefaults("show-up"), count: 12 })).toEqual({ config: { style: "qualitative", kind: "vague", sessionsPerWeek: 7 } });
    expect(cardGoal("number", { ...cardDefaults("number"), unit: "  ", sessions: Number.NaN, sessionsLabel: "" })).toEqual({ config: { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessions: { count: 3, per: "week" } } });
    // A check-in is one amount a day, so a period holds no more sessions than it has days.
    const most = (sessionsPer: string, sessions: number) => {
      const made = cardGoal("number", { ...cardDefaults("number"), sessions, sessionsPer });
      return "config" in made && made.config.style === "qualitative" && made.config.kind === "concrete" ? made.config.sessions : undefined;
    };
    expect(most("day", 3)).toMatchObject({ count: 1, per: "day" });
    expect(most("week", 9)).toMatchObject({ count: 7, per: "week" });
    expect(most("month", 40)).toMatchObject({ count: MOST_SESSIONS.month, per: "month" });
    expect(most("fortnight", 2)).toMatchObject({ count: 2, per: "week" });
    expect(cardGoal("number", { ...cardDefaults("number"), per: "year" })).toMatchObject({ config: { target: { amount: 500, per: "session" } } });
    expect(cardGoal("rate", { ...cardDefaults("rate"), cadence: "daily", start: 13 })).toEqual({ config: { style: "rating", cadence: "daily", target: 10, start: 10 } });
    expect(cardGoal("rate", { ...cardDefaults("rate"), cadence: "yearly" as never })).toMatchObject({ config: { cadence: "weekly" } });
  });

  it("set a rating card's target two above where the user puts themselves, never past 10", () => {
    const target = (start: number) => {
      const made = cardGoal("rate", { ...cardDefaults("rate"), start });
      return "config" in made && made.config.style === "rating" ? made.config.target : null;
    };
    expect([1, 4, 6, 7, 8, 9, 10].map(target)).toEqual([3, 6, 8, 9, 10, 10, 10]);
  });

  it("read a saved goal back into its card, to change it in place", () => {
    for (const key of GOAL_CARDS.map((c) => c.key)) {
      const made = cardGoal(key, cardDefaults(key));
      const back = cardOf(made);
      expect(back.key).toBe(key);
      expect(cardGoal(back.key, back.values)).toEqual(made);
    }
    const shapes = [
      { ...cardDefaults("number"), count: 5, unit: "miles", sessions: 6, sessionsPer: "month", sessionsLabel: "runs" },
      { ...cardDefaults("number"), count: 100, unit: "pushups", per: "day" },
      { ...cardDefaults("rate"), cadence: "monthly" as const, start: 3 },
    ];
    for (const values of shapes) {
      const key = values.cadence === "monthly" && values.start === 3 ? "rate" : "number";
      const made = cardGoal(key, values);
      expect(cardGoal(cardOf(made).key, cardOf(made).values)).toEqual(made);
    }
    expect(cardOf({ config: { style: "rating", cadence: "daily", target: 7, start: 5 } }).values.start).toBe(5);
    expect(cardOf({ task: { dueOn: "2027-03-01" } }).values.dueOn).toBe("2027-03-01");
  });

  it("read a goal saved as sessions a week, before 2026-12-14, into the same card and the same settings", () => {
    const before = { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessionsPerWeek: 4, unit: "words" } as const;
    const back = cardOf({ config: before });
    expect(back.key).toBe("number");
    expect(back.values).toMatchObject({ count: 500, unit: "words", per: "session", sessions: 4, sessionsPer: "week" });
  });

  it("let an area go with no goal, shown plainly as watched", () => {
    expect(WATCHING).toBe(t("goals.watching"));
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

  it("concrete, per session with sessions a period, or a total (ADR-0028)", () => {
    expect(whatHundredMeans("Running", { config: { style: "qualitative", kind: "concrete", target: { amount: 5, per: "session" }, sessions: { count: 6, per: "month", label: "runs" }, unit: "miles" } })).toBe(
      t("goals.hundred-concrete-sessions", { target: t("goals.amount-a", { amount: "5 miles", per: "session" }), sessions: t("goals.sessions-per", { count: "6", sessions: "runs", per: "month" }), every: every("month") }),
    );
    expect(whatHundredMeans("Writing", { config: { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessions: { count: 4, per: "week" } } })).toBe(
      t("goals.hundred-concrete-sessions", { target: t("goals.amount-a", { amount: "500", per: "session" }), sessions: t("goals.sessions-per", { count: "4", sessions: t("goals.sessions-label"), per: "week" }), every: every("week") }),
    );
    expect(whatHundredMeans("Saving", { config: { style: "qualitative", kind: "concrete", target: { amount: 500, per: "quarter" }, unit: "dollars" } })).toBe(
      t("goals.hundred-concrete-total", { target: t("goals.amount-a", { amount: "500 dollars", per: "quarter" }), every: t("goals.every-quarter") }),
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
    expect(whatHundredMeans("Calm", { config: { style: "rating", cadence: "monthly", target: 8 } })).toBe(t("goals.hundred-rating", { what: "Calm", target: 8, cadence: "month" }));
  });

  it("a one-off task: done on time", () => {
    expect(whatHundredMeans("Book the dentist", { task: { dueOn: "2027-02-12" } })).toBe(t("goals.hundred-task", { what: "Book the dentist", by: "Friday, February 12th 2027" }));
    expect(whatHundredMeans("Fix the gate", { task: { dueOn: null } })).toBe(t("goals.hundred-task", { what: "Fix the gate", by: t("goals.hundred-quarter-end") }));
    expect(whatHundredMeans(" ", { config: { style: "frequency", per: "week", times: 3 } })).toBe(t("goals.hundred-frequency", { what: t("goals.hundred-it"), times: times(3), per: "week", every: every("week") }));
  });
});
