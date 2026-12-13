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
