/**
 * The meeting's keys (docs/design/visual-pass.md): the left and right arrows
 * do what Back and Continue do, unless a field is being typed in or the felt
 * slider has the keys (it moves by the arrows itself). Any modifier held
 * leaves the key alone, so Ctrl+Shift+E and the system's own shortcuts are
 * never taken. Pure: the stepper listens.
 */

/** Where the key was pressed: a field being typed in, a control that uses arrows, or anywhere else. */
export type KeyTarget = "field" | "arrows" | "other";

export interface KeyPress {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly defaultPrevented: boolean;
  readonly repeat: boolean;
}

export function arrowMove(press: KeyPress, target: KeyTarget): "back" | "next" | null {
  if (press.defaultPrevented || press.repeat || target !== "other") return null;
  if (press.ctrlKey || press.shiftKey || press.altKey || press.metaKey) return null;
  if (press.key === "ArrowLeft") return "back";
  if (press.key === "ArrowRight") return "next";
  return null;
}

/**
 * What Enter does in a one-line field (Noah, 2026-12-14): it goes on to the
 * next empty text field on the step, one line or several, looking past the
 * one it is in and then round from the top; dropdowns, sliders and buttons
 * are never fields. In the last text field, or with nothing left empty, it
 * does what Continue does. In a field of several lines it is a new line, so
 * this is never asked. `filled` is each text field on the step, in order,
 * and whether it holds anything; `at` is the one Enter was pressed in.
 * Returns the index of the field to go to, or "next".
 */
export function enterMove(filled: readonly boolean[], at: number): number | "next" {
  if (at >= filled.length - 1) return "next";
  const order = [...filled.keys()].filter((i) => i > at).concat([...filled.keys()].filter((i) => i < at));
  return order.find((i) => !filled[i]) ?? "next";
}

/**
 * Whether an Enter is one to act on: not an input method's own Enter that
 * ends a composition (WebKit gives it key code 229), not held, not already
 * handled, and no modifier.
 */
export function plainEnter(press: KeyPress & { readonly isComposing?: boolean; readonly keyCode?: number }): boolean {
  if (press.key !== "Enter" || press.isComposing || press.keyCode === 229 || press.repeat || press.defaultPrevented) return false;
  return !(press.ctrlKey || press.shiftKey || press.altKey || press.metaKey);
}
