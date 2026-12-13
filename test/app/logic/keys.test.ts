import { describe, expect, it } from "vitest";
import { arrowMove, type KeyPress } from "../../../app/src/logic/keys.ts";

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
