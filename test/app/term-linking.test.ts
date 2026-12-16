// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { unsavedContent } from "../../app/src/logic/content-files.ts";
import { h } from "../../app/src/ui/dom.ts";
import { keepLinked, linkWithin } from "../../app/src/ui/term.ts";

// An invented glossary: none of these is a Waystone word.
const GLOSSARY = "[zorby]\nAn invented example reminder.\n\n[glow mark]\nAnother invented example reminder.\n";
const WORDS = ["zorby", "glow mark"];

const linkedIn = (root: Element) => [...root.querySelectorAll(".term")].map((t) => t.textContent);

describe("Waystone words linked across a step's card (ADR-0026)", () => {
  beforeEach(() => void unsavedContent.set("glossary.txt", GLOSSARY));
  afterEach(() => void unsavedContent.delete("glossary.txt"));

  it("in its heading, its questions and a field's label, every time, but never in a button, a field or the user's own words", () => {
    const card = h(
      "article",
      {},
      h("h1", {}, "Your 7-glow mark"),
      h("p", {}, "Zorbies, and one more zorby."),
      h("label", {}, h("span", {}, "Which zorby?"), h("input", { type: "text", value: "zorby" })),
      h("label", {}, h("input", { type: "radio" }), h("span", {}, "A zorby to pick")),
      h("button", { type: "button" }, "Add a zorby"),
      h("textarea", {}, "zorby"),
      h("div", { role: "slider" }, "zorby"),
      h("h2", { "data-own": true }, "My zorby"),
    );
    linkWithin(card, WORDS);
    expect(linkedIn(card)).toEqual(["glow mark", "Zorbies", "zorby", "zorby"]);
    expect(card.querySelector("h1 .term")?.getAttribute("data-tip")).toBe("Another invented example reminder.");
    expect(card.querySelector("h1")!.textContent).toBe("Your 7-glow mark");
    // Linking twice adds nothing.
    linkWithin(card, WORDS);
    expect(linkedIn(card)).toHaveLength(4);
  });

  it("only the words it is given", () => {
    const card = h("article", {}, h("p", {}, "A zorby by the glow mark."));
    linkWithin(card, ["glow mark"]);
    expect(linkedIn(card)).toEqual(["glow mark"]);
  });

  it("in what the card draws later, a page or a line added after it is shown", async () => {
    const card = h("article", {}, h("p", {}, "A zorby."));
    document.body.append(card);
    keepLinked(card, WORDS);
    await Promise.resolve();
    expect(linkedIn(card)).toEqual(["zorby"]);
    const page = h("div", {}, h("h2", {}, "Glow marks"));
    card.append(page);
    page.querySelector("h2")!.textContent = "Two zorbies";
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(linkedIn(card)).toEqual(["zorby", "zorbies"]);
    card.remove();
  });

  it("a tap on a word in a field's label shows its reminder and leaves the field alone", () => {
    const input = h("input", { type: "text" });
    const label = h("label", {}, h("span", {}, "Which zorby?"), input);
    document.body.append(label);
    linkWithin(label, WORDS);
    const word = label.querySelector<HTMLElement>(".term")!;
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    word.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement).not.toBe(input);
    label.remove();
  });
});
