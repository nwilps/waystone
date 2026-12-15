// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { dropdown } from "../../app/src/ui/dropdown.ts";
import { h } from "../../app/src/ui/dom.ts";

const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

// Invented options: the component's structure and behaviour, not any shipped words.
function make(onChange = vi.fn()) {
  const select = h("select", { "aria-label": "Fruit", onchange: onChange }, ["Apple", "Banana", "Blueberry", "Cherry"].map((f, i) => h("option", { value: f.toLowerCase(), selected: i === 1 }, f))) as HTMLSelectElement;
  const element = dropdown(select);
  document.body.append(element);
  const toggle = element.querySelector(".dropdown-button") as HTMLButtonElement;
  const list = element.querySelector("[role='listbox']") as HTMLElement;
  return { select, element, toggle, list, onChange };
}

describe("a dropdown (third round)", () => {
  afterEach(() => document.body.replaceChildren());

  it("hides the select, keeps its value, and shows it on a named button", () => {
    const { select, toggle, list } = make();
    expect(select.hidden).toBe(true);
    expect(toggle.getAttribute("aria-label")).toBe("Fruit");
    expect(toggle.textContent).toBe("Banana");
    expect(toggle.querySelector("svg")).not.toBeNull();
    expect(list.hidden).toBe(true);
    select.value = "cherry";
    select.dispatchEvent(new Event("change"));
    expect(toggle.textContent).toBe("Cherry");
  });

  it("opens from the keyboard, moves with the arrows and letters, and picks with Enter", () => {
    const { select, toggle, list, onChange } = make();
    key(toggle, "ArrowDown");
    expect(list.hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(list.querySelector(".dropdown-active")!.textContent).toBe("Banana");
    key(list, "ArrowDown");
    expect(list.querySelector(".dropdown-active")!.textContent).toBe("Blueberry");
    key(list, "c");
    expect(list.querySelector(".dropdown-active")!.textContent).toBe("Cherry");
    key(list, "a");
    key(list, "Enter");
    expect(list.hidden).toBe(true);
    expect(select.value).toBe("apple");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(toggle);
  });

  it("closes on Escape without a change", () => {
    const { select, toggle, list, onChange } = make();
    toggle.click();
    key(list, "End");
    key(list, "Escape");
    expect(list.hidden).toBe(true);
    expect(select.value).toBe("banana");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("picks by click, and follows the select being disabled", async () => {
    const { select, toggle, list } = make();
    toggle.click();
    (list.children[3] as HTMLElement).click();
    expect(select.value).toBe("cherry");
    select.disabled = true;
    await new Promise((r) => setTimeout(r, 0));
    expect(toggle.disabled).toBe(true);
  });

  // Fourth round: open, the list sits in a layer on the body, out of any card that could clip it.
  it("opens in a layer on the body, out of every card, and goes back beside its button when closed", () => {
    const { element, toggle, list } = make();
    toggle.click();
    expect(list.parentElement).toBe(document.body);
    expect(element.contains(list)).toBe(false);
    key(list, "Escape");
    expect(list.parentElement).toBe(element);
  });

  it("opens upward when there is more room above than below, and never taller than its room", () => {
    const { toggle, list } = make();
    vi.spyOn(toggle, "getBoundingClientRect").mockReturnValue({ top: 600, bottom: 630, left: 10, right: 110, width: 100, height: 30, x: 10, y: 600, toJSON: () => ({}) });
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(700);
    vi.spyOn(list, "scrollHeight", "get").mockReturnValue(200);
    toggle.click();
    expect(list.classList.contains("dropdown-above")).toBe(true);
    expect(list.style.getPropertyValue("--dropdown-room")).toBe("600px");
    key(list, "Escape");
    vi.restoreAllMocks();
  });

  it("closes when the screen it was on is redrawn", async () => {
    const { element, toggle, list } = make();
    toggle.click();
    element.remove();
    await new Promise((r) => setTimeout(r, 0));
    expect(list.hidden).toBe(true);
    expect(list.isConnected).toBe(false);
  });
});
