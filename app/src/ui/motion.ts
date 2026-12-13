/**
 * Motion (docs/design/visual-pass.md): a soft slide and fade as a meeting's
 * slide comes in, from the side it is travelled to. Nothing waits on it: the
 * new slide is already there and usable, and Reduce motion sets the
 * animation's length to nothing in tokens.css.
 */

export type Travel = "forward" | "back";

export function slideIn(element: HTMLElement, travel: Travel): void {
  element.classList.remove("slide-forward", "slide-back");
  // Read once so the animation starts again even on the same element.
  void element.offsetWidth;
  element.classList.add(travel === "back" ? "slide-back" : "slide-forward");
}
