import { describe, expect, it } from "vitest";
import { guess, isAdvanced, locationOf, usesIn, useOf } from "../../../app/src/dev/locations.ts";
import { UNMARKED } from "../../../app/src/dev/marks.ts";
import { SOURCES } from "../../../app/src/dev/sources.ts";
import { entriesOf, kindOf, type Entry } from "../../../app/src/dev/wording.ts";
import { CONTENT_PATHS, plainContentText } from "../../../app/src/logic/content-files.ts";

/*
 * DEV-TOOLS (ADR-0029), temporary: where each line of words shows up, in
 * plain English. Invented example code and keys only.
 */

const entry = (path: string, section: string, extra: Partial<Entry> = {}): Entry => ({ path, line: 1, section, role: "words", words: "Example words", indent: "", marker: "", tags: "", first: true, ...extra });

describe("where words show up", () => {
  const sources = {
    "/app/src/screens/example.ts": [
      'const t = copyFrom("interface/everyday.txt");',
      'const s = copyFrom("interface/shared.txt");',
      'button(t("dashboard.go"), () => go(), { icon: ArrowRight });',
      'h("input", { type: "text", "aria-label": t("dashboard.name-field"), placeholder: s("goal-form.hint") });',
      'h("h2", {}, t("dashboard.big"));',
      'problem.say(t("dashboard.oops"));',
      'h("p", { class: "quiet" }, t("dashboard.aside"));',
      'h("label", { class: "field" }, `${t("dashboard.field")} `, input);',
      'GOALS.map((g) => t(`dashboard.card-${g}`));',
      'other("dashboard.ignored");',
    ].join("\n"),
    "/app/src/logic/report.ts": 'const t = copyFrom("interface/meetings.txt");\nout.push(t("report.heading"), t("report.file-yearly"));',
  };
  const uses = usesIn(sources);

  it("reads what each key is from the code that uses it", () => {
    const use = (path: string, key: string) => useOf(entry(path, key), uses);
    expect(use("interface/everyday.txt", "dashboard.go")).toBe("button");
    expect(use("interface/everyday.txt", "dashboard.name-field")).toBe("read-aloud");
    expect(use("interface/shared.txt", "goal-form.hint")).toBe("placeholder");
    expect(use("interface/everyday.txt", "dashboard.big")).toBe("heading");
    expect(use("interface/everyday.txt", "dashboard.oops")).toBe("message");
    expect(use("interface/everyday.txt", "dashboard.aside")).toBe("quiet");
    expect(use("interface/everyday.txt", "dashboard.field")).toBe("label");
    expect(use("interface/everyday.txt", "dashboard.card-often")).toBe("words");
    expect(use("interface/meetings.txt", "report.heading")).toBe("report");
    expect(use("interface/meetings.txt", "report.file-yearly")).toBe("file");
    // A call that isn't to a copy function says nothing; the key's name is the fallback.
    expect(use("interface/everyday.txt", "dashboard.ignored")).toBe(guess("dashboard.ignored"));
  });

  it("falls back on what a key's name says", () => {
    expect(guess("profile.day-placeholder")).toBe("placeholder");
    expect(guess("levels.core-detail")).toBe("quiet");
    expect(guess("profile.name-missing")).toBe("message");
    expect(guess("stones.none")).toBe("empty");
    expect(guess("common.goals-many")).toBe("count");
    expect(guess("report.file-quarterly")).toBe("file");
  });

  it("names the screen, then what the words are on it", () => {
    expect(locationOf(entry("interface/onboarding.txt", "levels.go"), { exact: new Map([["interface/onboarding.txt|levels.go", "button"]]), prefixes: [] })).toMatch(/^Levels screen, button$/);
    expect(locationOf(entry("interface/everyday.txt", "dashboard.go"), uses)).toBe("Dashboard, button");
    expect(locationOf(entry("interface/meetings.txt", "report.file-yearly"), uses)).toBe("The report file's name");
    expect(locationOf(entry("onboarding/script.txt", "levels", { role: "heading" }), uses)).toMatch(/^First meeting, Levels screen, heading$/);
    expect(locationOf(entry("meetings/quarterly-pool.txt", "example", { role: "question", tags: " @spiritual" }), uses)).toMatch(/@spiritual/);
  });

  it("keeps words never shown, and words saved as data, under Advanced", () => {
    expect(isAdvanced(entry("interface/everyday.txt", "dashboard.name-field"), uses)).toBe(true);
    expect(isAdvanced(entry("interface/meetings.txt", "report.file-yearly"), uses)).toBe(true);
    for (const key of UNMARKED) {
      const [path, section] = key.split("|") as [string, string];
      expect(isAdvanced(entry(path, section), uses), key).toBe(true);
    }
    expect(isAdvanced(entry("interface/everyday.txt", "dashboard.go"), uses)).toBe(false);
    expect(isAdvanced(entry("onboarding/script.txt", "levels"), uses)).toBe(false);
  });

  it("gives every real line of words a place, read from the app's own code", () => {
    const real = usesIn(SOURCES);
    const all = CONTENT_PATHS.filter((p) => kindOf(p) !== null).flatMap((p) => entriesOf(p, plainContentText(p)));
    for (const e of all) expect(locationOf(e, real).length, `${e.path} line ${e.line}`).toBeGreaterThan(8);
    const copy = all.filter((e) => kindOf(e.path) === "copy");
    // The code says what most keys are: buttons, words read aloud, hints in boxes all turn up.
    const found = new Set(copy.map((e) => useOf(e, real)));
    for (const use of ["button", "read-aloud", "placeholder", "heading", "message", "report", "file"] as const) expect(found).toContain(use);
  });
});
