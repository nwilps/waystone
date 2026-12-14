/**
 * DEV-TOOLS (ADR-0022, ADR-0015's layout scaling): the window's size, dev mode
 * only. Temporary, to learn the CSS viewport and device pixel ratio Noah's
 * window really has before the reference size (`--reference-width`,
 * `--reference-height` in tokens.css) is re-anchored.
 *
 * Drawn only by `devSettingsSection`, after the shell says dev mode is on, so
 * a build for real use leaves it out (`test/app/dev/release.test.ts`).
 */
import { copyFrom } from "../logic/copy.ts";
import { h } from "../ui/dom.ts";

const t = copyFrom("interface/everyday.txt");

/** Rounded for reading: at most three decimals, no trailing zeros. */
const plain = (n: number) => String(Math.round(n * 1000) / 1000);

/**
 * The window in CSS pixels, its device pixel ratio, and what one `--unit` comes
 * to in pixels, kept up to date as the window is resized or moved to another
 * display. The unit is measured from a hidden probe 100 units wide: a custom
 * property's computed value is its text, not a length.
 */
export function windowReadout(): HTMLElement {
  const probe = h("span", { class: "dev-unit-probe", "aria-hidden": "true" });
  const size = h("p", { class: "quiet" });
  const ratio = h("p", { class: "quiet" });
  const unit = h("p", { class: "quiet" });
  const section = h("div", { class: "window-section" }, h("h4", {}, t("dev.window")), size, ratio, unit, probe);

  let display: MediaQueryList | null = null;
  // Once it has been on screen, it stops listening when it is gone (Settings closed).
  let drawn = false;
  const update = () => {
    if (section.isConnected) drawn = true;
    else if (drawn) return stop();
    size.textContent = t("dev.window-size", { width: String(window.innerWidth), height: String(window.innerHeight) });
    ratio.textContent = t("dev.window-ratio", { ratio: plain(window.devicePixelRatio) });
    unit.textContent = t("dev.window-unit", { unit: plain(probe.getBoundingClientRect().width / 100) });
    watchRatio();
  };
  // A change of display scaling fires no resize: a query for the ratio as it is now changes instead.
  const watchRatio = () => {
    display?.removeEventListener("change", update);
    display = window.matchMedia?.(`(resolution: ${window.devicePixelRatio}dppx)`) ?? null;
    display?.addEventListener("change", update);
  };
  const stop = () => {
    window.removeEventListener("resize", update);
    display?.removeEventListener("change", update);
  };

  window.addEventListener("resize", update);
  // Measured again once it is on screen: before that the probe has no width.
  requestAnimationFrame(update);
  update();
  return section;
}
