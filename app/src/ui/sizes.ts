/**
 * Sizes handed to the stylesheet as plain pixels (ADR-0015, the text's size).
 *
 * WebKitGTK zooms a font-size holding viewport or container units by its page
 * zoom a second time, and WebKitGTK 2.52 does the same to a length registered
 * with @property, so the stylesheet uses neither for anything that reaches a
 * font-size. Instead the window, and each container that sizes words, is
 * measured here and set as a custom property in pixels; the formulas that use
 * them stay in tokens.css and app.css.
 */

/** Sets `--window-width` and `--window-height` on the root, now and whenever the window changes size. */
export function startWindowSize(): void {
  const root = document.documentElement;
  // innerWidth and innerHeight are what 100vw and 100vh are, in CSS pixels after the page zoom.
  const set = () => {
    root.style.setProperty("--window-width", `${window.innerWidth}px`);
    root.style.setProperty("--window-height", `${window.innerHeight}px`);
  };
  set();
  window.addEventListener("resize", set);
}

/**
 * Sets `--<name>-width` and `--<name>-height` on `element`: its content box,
 * what 100cqw and 100cqh would be inside it, kept up to date as it changes size.
 */
export function watchSize(element: HTMLElement, name: string): void {
  if (typeof ResizeObserver !== "function") return;
  new ResizeObserver(([entry]) => {
    if (!entry) return;
    const box = entry.contentBoxSize?.[0];
    element.style.setProperty(`--${name}-width`, `${box?.inlineSize ?? entry.contentRect.width}px`);
    element.style.setProperty(`--${name}-height`, `${box?.blockSize ?? entry.contentRect.height}px`);
  }).observe(element);
}
