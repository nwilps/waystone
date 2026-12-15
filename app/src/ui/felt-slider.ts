/**
 * The felt-score slider (ADR-0023): one component everywhere a felt score is
 * set, the year's included. Wide and analogue, like tuning an old radio: no
 * number while it moves, only a word that shifts under it (rough, mixed,
 * steady, good, bright); soft detents every ten; and a small number once it
 * is let go. The arrow keys move it by one, Page Up and Down by ten. Until
 * it is touched it sits unset, with no thumb at all.
 *
 * A score already set for good shows where it was set, and can't be moved.
 */
import { copyFrom } from "../logic/copy.ts";
import { FELT, feltWord, keyStep, settle } from "../logic/felt.ts";
import { feltColourCss } from "../logic/felt-colour.ts";
import { h } from "./dom.ts";
import { ledGauge, type LedGauge } from "./led-gauge.ts";

const t = copyFrom("interface/shared.txt");

export interface FeltSlider {
  readonly element: HTMLElement;
  /** The value now, or null while it is unset. */
  value(): number | null;
}

export function feltSlider(options: {
  label: string;
  value: number | null;
  /** Set for good: shown, not moved. */
  fixed?: boolean;
  onChange?: (score: number) => void;
}): FeltSlider {
  let value = options.value;
  const thumb = h("span", { class: "felt-thumb" });
  const detents = Array.from({ length: 100 / FELT.detentEvery + 1 }, (_, i) => {
    const mark = h("span", { class: "felt-detent" });
    mark.style.setProperty("--at", String(i / (100 / FELT.detentEvery)));
    return mark;
  });
  const track = h(
    "div",
    {
      class: "felt-track",
      role: "slider",
      tabindex: options.fixed ? -1 : 0,
      "aria-label": options.label,
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      "aria-disabled": options.fixed ? "true" : null,
    },
    detents,
    thumb,
  );
  const word = h("span", { class: "felt-word" });
  const number = h("span", { class: "felt-number" });
  const element = h("div", { class: `felt-slider${options.fixed ? " felt-set" : ""}` }, track, h("p", { class: "felt-reading", "aria-hidden": "true" }, word, number));

  /** Shows `at` (0 to 100): the thumb and the word always, the number only when settled. */
  const show = (at: number | null, settled: boolean) => {
    element.classList.toggle("felt-unset", at === null);
    element.classList.toggle("felt-moving", !settled);
    if (at === null) {
      word.textContent = options.fixed ? "" : t("felt-slider.unset");
      number.textContent = "";
      track.removeAttribute("aria-valuenow");
      track.setAttribute("aria-valuetext", t("felt-slider.not-set"));
      return;
    }
    thumb.style.setProperty("--at", String(at / 100));
    const rounded = Math.round(at);
    word.textContent = feltWord(rounded);
    number.textContent = settled ? String(rounded) : "";
    track.setAttribute("aria-valuenow", String(rounded));
    track.setAttribute("aria-valuetext", t("felt-slider.reading", { word: feltWord(rounded), score: rounded }));
  };

  const commit = (next: number) => {
    value = next;
    show(value, true);
    options.onChange?.(value);
  };

  if (!options.fixed) {
    const at = (event: PointerEvent) => {
      const box = track.getBoundingClientRect();
      return box.width > 0 ? Math.min(100, Math.max(0, ((event.clientX - box.left) / box.width) * 100)) : (value ?? 50);
    };
    let dragging = false;
    let raw = 0;
    track.addEventListener("pointerdown", (event) => {
      dragging = true;
      track.setPointerCapture?.(event.pointerId);
      raw = at(event);
      show(raw, false);
      track.focus();
    });
    track.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      raw = at(event);
      show(raw, false);
    });
    const release = () => {
      if (!dragging) return;
      dragging = false;
      commit(settle(raw));
    };
    track.addEventListener("pointerup", release);
    track.addEventListener("pointercancel", release);
    track.addEventListener("keydown", (event) => {
      const next = keyStep(value, event.key);
      if (next === null) return;
      event.preventDefault();
      commit(next);
    });
  }
  show(value, true);
  return { element, value: () => value };
}

/**
 * A felt score on the LED gauge (Noah, 2026-12-14): a hundred bars, 1 to
 * 100, each its own colour from a dark red through orange and yellow to a
 * deep green (logic/felt-colour.ts). The onboarding's felt scores are set
 * on it. A score from before, set on the slider's 0 to 100, shows a 0 at 1.
 */
export function feltGauge(options: { label: string; value: number | null; fixed?: boolean; onChange?: (score: number) => void }): LedGauge {
  return ledGauge({
    label: options.label,
    value: options.value === null ? null : Math.min(100, Math.max(1, Math.round(options.value))),
    bars: 100,
    colour: feltColourCss,
    unset: t("felt-slider.not-set"),
    fixed: options.fixed,
    onChange: options.onChange,
  });
}

/** A small, still mark of a felt score: where the slider sat, for a review or a card. */
export function feltMark(score: number | null, label: string): HTMLElement {
  const dot = h("span", { class: "felt-mark-dot" });
  if (score !== null) dot.style.setProperty("--at", String(score / 100));
  return h(
    "span",
    { class: "felt-mark", role: "img", "aria-label": score === null ? t("felt-slider.mark-unset", { label }) : t("felt-slider.mark", { label, word: feltWord(score), score }) },
    h("span", { class: "felt-mark-line" }, score === null ? null : dot),
    h("span", { class: "felt-mark-number" }, score === null ? "–" : String(score)),
  );
}

/** A felt score as its number alone, with no line or dot, so it doesn't look like something to move (a level's card). */
export function feltNumber(score: number | null, label: string): HTMLElement {
  return h(
    "span",
    { class: "felt-mark-number felt-number-alone", role: "img", "aria-label": score === null ? t("felt-slider.mark-unset", { label }) : t("felt-slider.mark", { label, word: feltWord(score), score }) },
    score === null ? "–" : String(score),
  );
}
