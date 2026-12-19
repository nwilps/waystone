/**
 * The LED gauge: a row of narrow, rounded bars like an audio level meter,
 * red on the left through yellow to green. The bars up to the value glow;
 * the rest stay dim in their own colour, so the shape always shows. Unset,
 * every bar is dim and the number is a dash.
 *
 * Click a bar, or drag across them; the arrow keys move it by one, Page Up
 * and Down by a tenth, Home and End to the ends; Delete or Backspace clears
 * it, where it can be cleared (`onClear`). The one control for every
 * rating in Waystone: with ten bars in three zones, every 1–10 rating (a
 * Signal, a 1–10 goal, a session's rating, a 1–10 goal's start); with a
 * hundred bars, each its own colour (`colour`), every felt score
 * (`feltGauge` in ui/felt-slider.ts). A `fixed` one is shown and can't be
 * moved.
 */
import { copyFrom } from "../logic/copy.ts";
import { gaugeKey, isClearKey, isLit, valueAt, zoneOf } from "../logic/led-gauge.ts";
import { h } from "./dom.ts";

const t = copyFrom("interface/shared.txt");

/** Keys pressed in a run save once, when they pause: each save is a row kept. */
const KEY_PAUSE_MS = 400;

export interface LedGauge {
  readonly element: HTMLElement;
  value(): number | null;
  /** Keeps a value still waiting on a pause in the keys: before leaving a step. */
  flush(): void;
}

export function ledGauge(options: {
  label: string;
  value: number | null;
  bars?: number;
  /** Each bar's own colour, as CSS, by its number; without it, the three zones. */
  colour?: (bar: number) => string;
  /** Said to a screen reader while unset. */
  unset?: string;
  /** Set for good: shown, not moved. */
  fixed?: boolean;
  onChange?: (value: number) => void;
  /** Cleared back to unset with Delete or Backspace; without it, those keys do nothing. */
  onClear?: () => void;
}): LedGauge {
  const bars = options.bars ?? 10;
  let value = options.value;
  const lights = Array.from({ length: bars }, (_, i) => {
    if (!options.colour) return h("span", { class: `led led-${zoneOf(i + 1, bars)}` });
    const light = h("span", { class: "led" });
    light.style.setProperty("--led-on", options.colour(i + 1));
    return light;
  });
  const row = h("span", { class: "led-bars" }, lights);
  const number = h("span", { class: "led-number", "aria-hidden": "true" });
  const element = h(
    "span",
    {
      class: `led-gauge${options.colour ? " led-fine" : ""}${options.fixed ? " led-fixed" : ""}`,
      role: "slider",
      tabindex: options.fixed ? -1 : 0,
      "aria-label": options.label,
      "aria-valuemin": 1,
      "aria-valuemax": bars,
      "aria-disabled": options.fixed ? "true" : null,
    },
    row,
    number,
  );

  const show = (at: number | null) => {
    lights.forEach((light, i) => light.classList.toggle("lit", isLit(i + 1, at)));
    element.classList.toggle("led-unset", at === null);
    number.textContent = at === null ? "–" : String(at);
    if (at === null) {
      element.removeAttribute("aria-valuenow");
      element.setAttribute("aria-valuetext", options.unset ?? t("led-gauge.not-set"));
    } else {
      element.setAttribute("aria-valuenow", String(at));
      element.setAttribute("aria-valuetext", t("led-gauge.reading", { value: at, max: bars }));
    }
  };
  const commit = (next: number) => {
    const changed = next !== value;
    value = next;
    show(value);
    if (changed) options.onChange?.(value);
  };

  if (options.fixed) {
    show(value);
    return { element, value: () => value, flush: () => undefined };
  }

  const at = (event: PointerEvent) => {
    const box = row.getBoundingClientRect();
    return valueAt(event.clientX, box.left, box.width, bars);
  };
  let dragging = false;
  let shown: number | null = value;
  element.addEventListener("pointerdown", (event) => {
    dragging = true;
    element.setPointerCapture?.(event.pointerId);
    element.focus();
    shown = at(event);
    show(shown);
  });
  element.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    shown = at(event);
    show(shown);
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    if (shown !== null) commit(shown);
  };
  element.addEventListener("pointerup", release);
  element.addEventListener("pointercancel", release);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: number | null = null;
  const flush = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (pending !== null) commit(pending);
    pending = null;
  };
  element.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (options.onClear && isClearKey(event.key)) {
      event.preventDefault();
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending = null;
      shown = null;
      show(null);
      if (value === null) return;
      value = null;
      options.onClear();
      return;
    }
    const next = gaugeKey(pending ?? value, event.key, bars);
    if (next === null) return;
    event.preventDefault();
    pending = next;
    show(next);
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, KEY_PAUSE_MS);
  });
  element.addEventListener("blur", flush);

  show(value);
  return { element, value: () => value, flush };
}
