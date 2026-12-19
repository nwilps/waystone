// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { PRIORITIES } from "../../app/src/screens/goal-form.ts";
import { LEVELS } from "../../app/src/screens/plan-editor.ts";
import { suppressSystemMenu } from "../../app/src/ui/context-menu.ts";
import { openDialog } from "../../app/src/ui/dialog.ts";

// ADR-0038: Waystone behaves as an app's window, not a web page.
const css = readFileSync("app/src/style/app.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (selector: RegExp) => [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, s]) => selector.test(s!)).map(([, s, body]) => ({ selector: s!.trim(), body: body! }));

describe("the system's right-click menu", () => {
  it("never opens, anywhere in the window", () => {
    const target = new EventTarget() as unknown as Document;
    suppressSystemMenu(target);
    const event = new Event("contextmenu", { cancelable: true });
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(readFileSync("app/src/main.ts", "utf8")).toMatch(/suppressSystemMenu\(document\)/);
  });
});

describe("selecting words", () => {
  it("is off across the window, and on in every field", () => {
    const off = rule(/^\s*html\s*$/).map((r) => r.body).join("");
    expect(off).toMatch(/(^|[;\s])user-select: none/);
    expect(off).toMatch(/-webkit-user-select: none/);
    const on = rule(/textarea/).find((r) => /user-select: text/.test(r.body));
    expect(on, "a rule for fields").toBeDefined();
    for (const field of ["input", "textarea", "[contenteditable]"]) expect(on!.selector.split(/\s*,\s*/)).toContain(field);
    expect(on!.body).toMatch(/-webkit-user-select: text/);
  });
});

describe("a dialog's close button", () => {
  const realShowModal = HTMLDialogElement.prototype.showModal;
  afterEach(() => {
    HTMLDialogElement.prototype.showModal = realShowModal;
    document.body.replaceChildren();
  });

  it("is not focused when the dialog opens, as a browser would leave it", () => {
    // As a browser does: open, and focus on the first thing that takes it.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
      this.querySelector<HTMLElement>("button, input")?.focus();
    };
    const dialog = openDialog("Example");
    const close = dialog.element.querySelector(".dialog-close")!;
    expect(close).not.toBeNull();
    expect(document.activeElement).not.toBe(close);
  });

  it("never takes a fill, at rest, on hover or with focus, and outranks the focus fill", () => {
    const states = rule(/\.dialog-close/);
    expect(states.length).toBeGreaterThan(1);
    for (const { body } of states) expect(body).toMatch(/background-image: none/);
    const lit = states.find((r) => /:hover/.test(r.selector) && /:focus-visible/.test(r.selector))!;
    // The focus fill is `:is(… [tabindex] …):not([role="slider"]):focus-visible`: three classes' worth. This rule
    // needs as many (`.dialog-close`, `:not(:disabled)`, the state) and comes after it, so it wins.
    expect(lit.selector).toMatch(/\.dialog-close:not\(:disabled\):is\(:hover, :focus, :focus-visible\)/);
    expect(css.indexOf(lit.selector)).toBeGreaterThan(css.search(/:not\(\[role="slider"\]\):focus-visible\s*\{/));
  });
});

describe("levels and priorities", () => {
  it("grow from left to right, smallest first", () => {
    expect(LEVELS.map((l) => l.value)).toEqual(["Light", "Important", "Core"]);
    expect(PRIORITIES.map((p) => p.value)).toEqual(["Low", "Medium", "High"]);
  });
});
