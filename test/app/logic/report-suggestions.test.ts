import { describe, expect, it } from "vitest";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import {
  GAP_GENTLE,
  GAP_STRONG,
  MAX_SIGNALS,
  MIX_GAP,
  UNLOGGED_SHARE,
  areaSuggestions,
  gapText,
  goalSuggestions,
  retargetOf,
} from "../../../app/src/logic/report-suggestions.ts";
import { describeConfig } from "../../../app/src/logic/styles.ts";

/* The Suggestions column (ADR-0032): words from meetings.txt, never pinned here. */
const t = copyFrom("interface/meetings.txt");
const fiveAWeek = { style: "frequency", per: "week", times: 5 } as const;

describe("the gap", () => {
  it("is tracked minus felt, signed, with a true minus", () => {
    expect(gapText(66, 61.4)).toBe("−5");
    expect(gapText(68, 72.3)).toBe("+4");
    expect(gapText(50, 50.2)).toBe("0");
    expect(gapText(50, null)).toBe("");
    expect(gapText(null, 40)).toBe("");
  });
});

describe("a goal's suggestions", () => {
  it("stay empty without a real signal", () => {
    expect(goalSuggestions({ felt: 70, tracked: 70 + GAP_GENTLE - 1 })).toEqual([]);
    expect(goalSuggestions({ felt: 70, tracked: 70 - GAP_GENTLE + 1 })).toEqual([]);
    expect(goalSuggestions({ felt: 70, tracked: null })).toEqual([]);
  });

  it("say felt above tracked gently from 10 points, with a lower target to try", () => {
    expect(goalSuggestions({ felt: 50, tracked: 50 - GAP_GENTLE, config: fiveAWeek })).toEqual([
      `${t("suggest.felt-above")} ${t("suggest.lower-to", { lower: describeConfig({ ...fiveAWeek, times: 4 }), current: describeConfig(fiveAWeek) })}`,
    ]);
    expect(goalSuggestions({ felt: 50, tracked: 38 })).toEqual([`${t("suggest.felt-above")} ${t("suggest.steadier")}`]);
  });

  it("say both targets whole, with their period, for every period", () => {
    for (const per of ["day", "week", "month", "quarter"] as const) {
      for (const times of [2, 3, 5]) {
        const config = { style: "frequency", per, times } as const;
        const [line] = goalSuggestions({ felt: 50, tracked: 50 - GAP_GENTLE, config });
        const lower = describeConfig({ ...config, times: times - 1 });
        const current = describeConfig(config);
        expect(line).toBe(`${t("suggest.felt-above")} ${t("suggest.lower-to", { lower, current })}`);
        // The current target carries its period, and the line never ends on a bare number.
        expect(line).toContain(current);
        // Each period is said differently, so the period is in the words.
        expect(current).not.toBe(describeConfig({ ...config, per: per === "week" ? "month" : "week" }));
        expect(line).not.toMatch(new RegExp(`\\b${times}\\W*$`));
      }
    }
    // Once is the least a frequency goal can ask: nothing lower to suggest.
    const once = { style: "frequency", per: "month", times: 1 } as const;
    expect(goalSuggestions({ felt: 50, tracked: 50 - GAP_GENTLE, config: once })).toEqual([`${t("suggest.felt-above")} ${t("suggest.steadier")}`]);
  });

  it("say a new target whole, with its period, for every style", () => {
    const pairs = [
      [{ style: "frequency", per: "month", times: 2 }, { style: "frequency", per: "month", times: 3 }],
      [{ style: "frequency", per: "day", times: 2 }, { style: "frequency", per: "day", times: 1 }],
      [{ style: "negative-frequency", per: "month", limit: 2 }, { style: "negative-frequency", per: "month", limit: 1 }],
      [{ style: "qualitative", kind: "vague", sessionsPerWeek: 2 }, { style: "qualitative", kind: "vague", sessionsPerWeek: 3 }],
      [{ style: "rating", cadence: "monthly", target: 6 }, { style: "rating", cadence: "monthly", target: 7 }],
    ] as const;
    for (const [before, after] of pairs) {
      const r = retargetOf(before, after)!;
      expect(r.target).toBe(describeConfig(after));
      const line = goalSuggestions({ felt: 50, tracked: 100, overflow: 150, retarget: r }).join(" ");
      expect(line).toContain(describeConfig(after));
    }
  });

  it("say it more strongly from 20 points", () => {
    expect(goalSuggestions({ felt: 60, tracked: 60 - GAP_STRONG, config: fiveAWeek })).toEqual([`${t("suggest.felt-well-above")} ${t("suggest.lower-or-steady")}`]);
    expect(goalSuggestions({ felt: 40, tracked: 40 + GAP_STRONG })).toEqual([`${t("suggest.felt-well-below")} ${t("suggest.raise")}`]);
    expect(goalSuggestions({ felt: 40, tracked: 52 })).toEqual([`${t("suggest.felt-below")} ${t("suggest.stretch")}`]);
  });

  it("say days weren't logged rather than a shortfall, when many weren't", () => {
    const unlogged = { missing: Math.ceil(84 * UNLOGGED_SHARE), days: 84 };
    expect(goalSuggestions({ felt: 60, tracked: 40, unlogged })).toEqual([`${t("suggest.felt-well-above")} ${t("suggest.unlogged", { count: 21, days: 84 })}`]);
    // On its own, ahead of what the scores say.
    expect(goalSuggestions({ felt: 50, tracked: 100, overflow: 300, unlogged: { missing: 80, days: 84 } })[0]).toBe(t("suggest.unlogged", { count: 80, days: 84 }));
    // A goal rated weekly has nothing most days, rightly.
    expect(goalSuggestions({ felt: 60, tracked: 62, unlogged: { missing: 77, days: 84 }, config: { style: "rating", cadence: "weekly", target: 6 } })).toEqual([]);
  });

  it("say when it went over target, and a new target set in this meeting", () => {
    const retarget = retargetOf({ style: "frequency", per: "week", times: 2 }, { style: "frequency", per: "week", times: 3 })!;
    expect(retarget.direction).toBe("up");
    expect(goalSuggestions({ felt: 75, tracked: 84, overflow: 125, retarget })).toEqual([`${t("suggest.over-target", { actual: 125 })} ${t("suggest.raised", { target: retarget.target })}`]);
    expect(retargetOf(fiveAWeek, { ...fiveAWeek, times: 4 })!.direction).toBe("down");
    expect(retargetOf(fiveAWeek, fiveAWeek)).toBeNull();
  });

  it("say when the goal was stopped, without advice on its target", () => {
    expect(goalSuggestions({ felt: 55, tracked: 48, stoppedOn: "2027-03-01" })).toEqual([t("suggest.stopped", { date: "1 Mar" })]);
    expect(goalSuggestions({ felt: 55, tracked: 30, stoppedOn: "2027-03-01", config: fiveAWeek })).toEqual([t("suggest.stopped", { date: "1 Mar" }), t("suggest.felt-well-above")]);
  });

  it("say when consistency and volume are far apart (ADR-0007, ADR-0008)", () => {
    expect(goalSuggestions({ felt: 60, tracked: 62, consistency: 50, volume: 50 + MIX_GAP })).toEqual([t("suggest.bursts")]);
    expect(goalSuggestions({ felt: 60, tracked: 62, consistency: 80, volume: 80 - MIX_GAP })).toEqual([t("suggest.thin")]);
    expect(goalSuggestions({ felt: 60, tracked: 62, consistency: 70, volume: 70 + MIX_GAP - 1 })).toEqual([]);
  });

  it("hold at most a few signals", () => {
    const busy = goalSuggestions({ felt: 30, tracked: 90, overflow: 140, stoppedOn: "2027-02-01", consistency: 40, volume: 90, unlogged: { missing: 50, days: 60 } });
    expect(busy).toHaveLength(MAX_SIGNALS);
  });
});

describe("an area's suggestions", () => {
  it("say only the gap, without advice on targets", () => {
    expect(areaSuggestions({ felt: 65, tracked: 40 })).toEqual([t("suggest.felt-well-above")]);
    expect(areaSuggestions({ felt: 60, tracked: 72 })).toEqual([t("suggest.felt-below")]);
    expect(areaSuggestions({ felt: 60, tracked: 55 })).toEqual([]);
  });
});
