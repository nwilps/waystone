/**
 * Felt scores (ADR-0023): set on the LED gauge's hundred bars everywhere,
 * the onboarding and every meeting alike (ui/led-gauge.ts), and shown still
 * as a small mark or a number once set. A score already set for good shows
 * where it was set, and can't be moved.
 */
import { copyFrom } from "../logic/copy.ts";
import { feltWord } from "../logic/felt.ts";
import { feltColourCss } from "../logic/felt-colour.ts";
import { h } from "./dom.ts";
import { ledGauge, type LedGauge } from "./led-gauge.ts";

const t = copyFrom("interface/shared.txt");

/**
 * A felt score on the LED gauge (Noah, 2026-12-14): a hundred bars, 1 to
 * 100, each its own colour from a dark red through orange and yellow to a
 * deep green (logic/felt-colour.ts). Every felt score is set on it. A score
 * from before, set on the old slider's 0 to 100, shows a 0 at 1.
 */
export function feltGauge(options: { label: string; value: number | null; fixed?: boolean; onChange?: (score: number) => void; onClear?: () => void }): LedGauge {
  return ledGauge({
    label: options.label,
    value: options.value === null ? null : Math.min(100, Math.max(1, Math.round(options.value))),
    bars: 100,
    colour: feltColourCss,
    unset: t("felt-slider.not-set"),
    fixed: options.fixed,
    onChange: options.onChange,
    onClear: options.onClear,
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
