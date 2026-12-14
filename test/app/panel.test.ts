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

  it("takes a plus in its title's corner: icon only, labelled, the same on every panel", () => {
    let clicked = 0;
    const card = panel("Example", h("p"), { plus: { label: "Add an example", onClick: () => (clicked += 1) } });
    const header = card.firstElementChild as HTMLElement;
    expect(header.tagName).toBe("HEADER");
    expect(header.classList.contains("panel-header")).toBe(true);
    expect(header.firstElementChild?.tagName).toBe("H3");
    expect(card.getAttribute("aria-label")).toBe("Example");
    const plus = header.querySelector("button")!;
    expect(plus.className).toBe("panel-plus");
    expect(plus.getAttribute("aria-label")).toBe("Add an example");
    expect(plus.title).toBe("Add an example");
    expect(plus.textContent).toBe("");
    expect(plus.querySelector("svg")).not.toBeNull();
    plus.click();
    expect(clicked).toBe(1);
    expect(panel("Example", null, { plus: null }).firstElementChild?.tagName).toBe("H3");
  });
});
