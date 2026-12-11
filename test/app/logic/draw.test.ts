import { describe, expect, it } from "vitest";
import { drawFields, drawQuestions, type PastDraw } from "../../../app/src/logic/draw.ts";

// Invented questions, not the pool's.
const pool = ["a1", "a2", "a3", "b1", "b2", "c1"].map((text) => ({ bucket: text[0]!, text }));
/** A fixed random source: the same draw each run. */
const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const past = (meetingId: string, drawnAt: string, ...prompts: string[]): PastDraw[] => prompts.map((prompt) => ({ meetingId, prompt, drawnAt }));

describe("the question draw", () => {
  it("draws the number asked for, spread across buckets, without repeats", () => {
    const drawn = drawQuestions(pool, [], 3, seeded());
    expect(drawn).toHaveLength(3);
    expect(new Set(drawn.map((d) => d.bucket)).size).toBe(3);
    expect(new Set(drawn.map((d) => d.text)).size).toBe(3);
  });

  it("leaves out questions asked at the last few meetings", () => {
    const history = [...past("m1", "2027-03-24", "a1", "b1"), ...past("m2", "2027-06-23", "c1", "a2")];
    for (let seed = 1; seed < 40; seed++) {
      const drawn = drawQuestions(pool, history, 2, seeded(seed)).map((d) => d.text);
      expect(drawn.sort()).toEqual(["a3", "b2"]);
    }
  });

  it("asks older questions again only once the recent window has passed", () => {
    const history = [...past("m1", "2027-03-24", "a1"), ...past("m2", "2027-06-23", "a2"), ...past("m3", "2027-09-23", "a3")];
    // With a window of two meetings, a1 is allowed again, but never-asked questions come first.
    const drawn = drawQuestions(pool, history, 4, seeded(), 2).map((d) => d.text);
    expect(drawn.sort()).toEqual(["a1", "b1", "b2", "c1"]);
  });

  it("reuses the questions asked longest ago when the pool runs short", () => {
    const small = pool.slice(0, 3);
    const history = [...past("m1", "2027-03-24", "a2"), ...past("m2", "2027-06-23", "a3"), ...past("m3", "2027-09-23", "a1")];
    expect(drawQuestions(small, history, 2, seeded()).map((d) => d.text)).toEqual(["a2", "a3"]);
  });
});

describe("a drawn screen's fields (ADR-0026)", () => {
  const set = ["Joy?", "Worry?", "Laugh?", "Fright?", "Unsettles?", "Excites?", "Mood?", "Helped?"];
  const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  it("draws four of the eight, kept in the content's order", () => {
    for (let seed = 1; seed < 20; seed++) {
      const drawn = drawFields(set, 4, seeded(seed));
      expect(drawn).toHaveLength(4);
      expect(drawn).toEqual(set.filter((s) => drawn.includes(s)));
    }
    expect(new Set(Array.from({ length: 20 }, (_, seed) => drawFields(set, 4, seeded(seed + 1)).join())).size).toBeGreaterThan(1);
  });

  it("takes them all when there are fewer than asked for", () => {
    expect(drawFields(["One?", "Two?"], 4, seeded(1))).toEqual(["One?", "Two?"]);
  });
});
