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

const running = new WeakMap<HTMLElement, Animation>();

/**
 * A part of a card growing in underneath, or folding away (Noah, fourth
 * round): its height eases from where it is to where it is going while it
 * fades, so the top of the card stays put and only its foot moves. Picked
 * again midway, it turns back from where it got to. With Reduce motion (its
 * length nothing in tokens.css), or where animation isn't there, it simply
 * shows or hides.
 */
export function unfold(element: HTMLElement, open: boolean): void {
  const length = parseFloat(getComputedStyle(element).getPropertyValue("--duration-unfold")) || 0;
  const from = element.hidden ? 0 : element.getBoundingClientRect().height;
  running.get(element)?.cancel();
  element.hidden = false;
  if (length <= 0 || typeof element.animate !== "function") {
    element.hidden = !open;
    return;
  }
  const to = open ? element.scrollHeight : 0;
  const opacity = open ? [0, 1] : [1, 0];
  const animation = element.animate(
    [
      { height: `${from}px`, opacity: opacity[0], overflow: "hidden" },
      { height: `${to}px`, opacity: opacity[1], overflow: "hidden" },
    ],
    { duration: length, easing: getComputedStyle(element).getPropertyValue("--ease-out").trim() || "ease-out" },
  );
  running.set(element, animation);
  animation.onfinish = () => {
    running.delete(element);
    element.hidden = !open;
  };
}
