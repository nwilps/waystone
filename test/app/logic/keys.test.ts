import { describe, expect, it } from "vitest";
import { arrowMove, enterMove, plainEnter, type KeyPress } from "../../../app/src/logic/keys.ts";

const press = (key: string, more: Partial<KeyPress> = {}): KeyPress => ({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, defaultPrevented: false, repeat: false, ...more });

describe("a meeting's arrow keys", () => {
  it("do what Back and Continue do", () => {
    expect(arrowMove(press("ArrowLeft"), "other")).toBe("back");
    expect(arrowMove(press("ArrowRight"), "other")).toBe("next");
    expect(arrowMove(press("ArrowUp"), "other")).toBeNull();
    expect(arrowMove(press("Enter"), "other")).toBeNull();
  });

  it("leave a field being typed in, and the felt slider, their own arrows", () => {
    expect(arrowMove(press("ArrowRight"), "field")).toBeNull();
    expect(arrowMove(press("ArrowLeft"), "arrows")).toBeNull();
  });

  it("are left alone with any modifier held, so no shortcut is taken", () => {
    for (const modifier of ["ctrlKey", "shiftKey", "altKey", "metaKey"] as const) expect(arrowMove(press("ArrowRight", { [modifier]: true }), "other")).toBeNull();
    expect(arrowMove(press("e", { ctrlKey: true, shiftKey: true }), "other")).toBeNull();
  });

  it("move once for a held key, and never for a key already handled", () => {
    expect(arrowMove(press("ArrowRight", { repeat: true }), "other")).toBeNull();
    expect(arrowMove(press("ArrowRight", { defaultPrevented: true }), "other")).toBeNull();
  });
});

describe("Enter in a one-line field (2026-12-14)", () => {
  it("goes on to the next empty field after it", () => {
    expect(enterMove([false, false, false], 0)).toBe(1);
    expect(enterMove([true, true, false, false], 0)).toBe(2);
    expect(enterMove([true, true, true, false], 1)).toBe(3);
  });

  it("goes round to an empty field above when every one below is filled", () => {
    expect(enterMove([false, true, true, true], 1)).toBe(0);
    expect(enterMove([true, false, true, true], 2)).toBe(1);
  });

  it("does what Continue does in the last field, empty fields above or not", () => {
    expect(enterMove([false, false, true], 2)).toBe("next");
    expect(enterMove([true], 0)).toBe("next");
    expect(enterMove([false], 0)).toBe("next");
  });

  it("does what Continue does when every other field is filled, the one it's in empty or not", () => {
    expect(enterMove([true, true, true], 0)).toBe("next");
    expect(enterMove([true, false, true], 1)).toBe("next");
  });

  it("acts only on a plain Enter: not an input method's, not held, not handled, no modifier", () => {
    expect(plainEnter(press("Enter"))).toBe(true);
    expect(plainEnter(press("a"))).toBe(false);
    expect(plainEnter({ ...press("Enter"), isComposing: true })).toBe(false);
    expect(plainEnter({ ...press("Enter"), keyCode: 229 })).toBe(false);
    expect(plainEnter(press("Enter", { repeat: true }))).toBe(false);
    expect(plainEnter(press("Enter", { defaultPrevented: true }))).toBe(false);
    for (const modifier of ["ctrlKey", "shiftKey", "altKey", "metaKey"] as const) expect(plainEnter(press("Enter", { [modifier]: true }))).toBe(false);
  });
});
