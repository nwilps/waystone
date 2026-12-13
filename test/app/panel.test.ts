// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { h } from "../../app/src/ui/dom.ts";
import { panel } from "../../app/src/ui/panel.ts";

// Invented titles: the helper's structure, not any shipped words.
describe("a dashboard panel", () => {
  it("is a labelled card with its title as a heading, then its body", () => {
    const body = h("p", {}, "body");
    const card = panel("Example", body);
    expect(card.tagName).toBe("SECTION");
    expect([...card.classList]).toEqual(["panel"]);
    expect(card.getAttribute("aria-label")).toBe("Example");
    expect(card.firstElementChild?.tagName).toBe("H3");
    expect(card.firstElementChild?.classList.contains("panel-title")).toBe(true);
    expect(card.firstElementChild?.textContent).toBe("Example");
    expect(card.lastElementChild).toBe(body);
  });

  it("scrolls only when asked, and takes its own class", () => {
    expect(panel("Example", []).classList.contains("panel-scroll")).toBe(false);
    const card = panel("Example", [h("p"), null, h("ul")], { scroll: true, className: "example-panel" });
    expect([...card.classList]).toEqual(["panel", "panel-scroll", "example-panel"]);
    expect([...card.children].map((c) => c.tagName)).toEqual(["H3", "P", "UL"]);
  });

  it("takes a header of its own, labelled from outside", () => {
    const header = h("header", {}, h("h2", {}, "Heading"));
    const card = panel(header, null, { label: "Example" });
    expect(card.firstElementChild).toBe(header);
    expect(card.getAttribute("aria-label")).toBe("Example");
    expect(card.children).toHaveLength(1);
  });
});
