import { describe, expect, it } from "vitest";
import { clearFlag, emptyChangeList, flagOf, flagProblem, flagWords, moveCard, parseChangeList, removeCard, saveCard, serialiseChangeList, setFlag } from "../../../app/src/dev/changes.ts";

// DEV-TOOLS (ADR-0027): the change list, temporary. Invented example notes only.
const flagged = () =>
  setFlag(
    setFlag(emptyChangeList(), { screen: "onboarding/levels", action: "merge", with: "onboarding/levels-intro", to: null, name: "Levels", note: "Say it once.\nThen move on.", date: "2026-12-11" }),
    { screen: "quarterly/tasks", action: "move", with: null, to: "after quarterly/reveal", name: "Open tasks", note: "", date: "2026-12-11" },
  );
const card = { title: "Read more", group: "goal-kinds", icon: "book-open", description: "Pages, chapters or whole books.", examples: ["Read twelve books this year", "Read before bed"], note: "A fifth kind, perhaps.", date: "2026-12-11" };

describe("the change list", () => {
  it("writes one section per flagged screen and per card, and reads it back the same", () => {
    const list = saveCard(flagged(), null, card);
    const text = serialiseChangeList(list);
    expect(text).toContain("## Flagged screens\n\n### onboarding/levels\n- Action: merge\n- With: onboarding/levels-intro\n- Screen: Levels\n- Note: Say it once.\n  Then move on.\n- Date: 2026-12-11\n");
    expect(text).toContain("### quarterly/tasks\n- Action: move\n- To: after quarterly/reveal\n");
    expect(text).toContain("## Mockup cards\n\n### Read more\n- Group: goal-kinds\n- Icon: book-open\n- Description: Pages, chapters or whole books.\n- Examples:\n  - Read twelve books this year\n  - Read before bed\n- Note: A fifth kind, perhaps.\n");
    const back = parseChangeList(text);
    expect(back).toEqual(list);
    expect(serialiseChangeList(back)).toBe(text);
  });

  it("reads a hand-edited file", () => {
    const hand = [
      "# My notes",
      "",
      "Some words of my own.",
      "",
      "## FLAGGED SCREENS (two)",
      "",
      "### `onboarding/cairn`",
      "* **action:** Merge with onboarding/opening",
      "* note: too slow",
      "and too long.",
      "",
      "### yearly/close",
      "- Action: remove",
      "- Mood: sure",
      "",
      "## Ideas",
      "",
      "Keep this.",
      "",
      "## mockup cards",
      "### Walk",
      "- icon: Footprints",
      "- Examples: Walk to work; Walk after dinner",
    ].join("\r\n");
    const list = parseChangeList(hand);
    expect(list.intro).toBe("# My notes\n\nSome words of my own.\n");
    expect(list.flags.map((f) => [f.screen, f.action, f.with, f.note])).toEqual([
      ["onboarding/cairn", "merge", "onboarding/opening", "too slow\nand too long."],
      ["yearly/close", "delete", null, ""],
    ]);
    // A field it doesn't know, and a section it doesn't know, are kept.
    expect(list.flags[1]!.extra).toEqual([["Mood", "sure"]]);
    expect(list.rest).toBe("## Ideas\n\nKeep this.\n");
    expect(list.cards).toMatchObject([{ title: "Walk", icon: "footprints", group: "goal-kinds", examples: ["Walk to work", "Walk after dinner"] }]);
    const again = serialiseChangeList(list);
    expect(again).toContain("- Mood: sure");
    expect(again).toContain("## Ideas\n\nKeep this.");
    expect(again.startsWith("# My notes\n\nSome words of my own.\n")).toBe(true);
    expect(parseChangeList(again)).toEqual(list);
  });

  it("starts from nothing, and tolerates a file of nonsense", () => {
    expect(parseChangeList("")).toEqual(emptyChangeList());
    expect(parseChangeList("just a line").flags).toEqual([]);
    expect(parseChangeList("## Flagged screens\n- Action: delete\n### a/b\n").flags).toMatchObject([{ screen: "a/b", action: "change" }]);
  });

  it("replaces a screen's flag, and clears it", () => {
    let list = flagged();
    list = setFlag(list, { screen: "onboarding/levels", action: "delete", with: null, to: null, name: "Levels", note: "", date: "2026-12-12" });
    expect(list.flags.map((f) => f.screen)).toEqual(["onboarding/levels", "quarterly/tasks"]);
    expect(flagOf(list, "onboarding/levels")!.action).toBe("delete");
    list = clearFlag(list, "onboarding/levels");
    expect(flagOf(list, "onboarding/levels")).toBeNull();
    expect(serialiseChangeList(list)).not.toContain("onboarding/levels");
  });

  it("says what a flag is, and what it still needs", () => {
    expect(flagWords(flagOf(flagged(), "onboarding/levels")!)).toBe("Merge with onboarding/levels-intro");
    expect(flagWords(flagOf(flagged(), "quarterly/tasks")!)).toBe("Move after quarterly/reveal");
    expect(flagProblem({ action: "merge", with: null, to: null, note: "" })).toMatch(/merge it with/);
    expect(flagProblem({ action: "move", with: null, to: null, note: "" })).toMatch(/where it should go/);
    expect(flagProblem({ action: "change", with: null, to: null, note: " " })).toMatch(/in the note/);
    expect(flagProblem({ action: "delete", with: null, to: null, note: "" })).toBeNull();
  });

  it("edits, reorders and removes mockup cards", () => {
    let list = saveCard(saveCard(emptyChangeList(), null, card), null, { ...card, title: "Cook at home", icon: "chef-hat" });
    list = saveCard(list, 0, { ...card, description: "Any book counts." });
    expect(list.cards.map((c) => c.description)).toEqual(["Any book counts.", card.description]);
    list = moveCard(list, 1, -1);
    expect(list.cards.map((c) => c.title)).toEqual(["Cook at home", "Read more"]);
    expect(moveCard(list, 0, -1)).toBe(list);
    list = removeCard(list, 0);
    expect(list.cards.map((c) => c.title)).toEqual(["Read more"]);
    expect(parseChangeList(serialiseChangeList(list)).cards).toEqual(list.cards);
  });
});
