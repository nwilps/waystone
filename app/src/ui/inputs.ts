/**
 * Small inputs shared by the onboarding and the dashboard.
 */
import { Minus, Plus } from "lucide";
import { copyFrom } from "../logic/copy.ts";
import { button, h } from "./dom.ts";

const t = copyFrom("interface/shared.txt");

/** A row of choices, one pressed. */
export function segmented<V extends string | number>(
  label: string,
  options: readonly { value: V; text: string }[],
  current: V | undefined,
  onPick: (value: V) => void,
): HTMLElement {
  const group = h("div", { class: "segmented", role: "group", "aria-label": label });
  const draw = (selected: V | undefined) => {
    group.replaceChildren(
      ...options.map((o) =>
        h(
          "button",
          {
            type: "button",
            class: "segment",
            "aria-pressed": String(o.value === selected),
            onclick: () => {
              draw(o.value);
              onPick(o.value);
            },
          },
          o.text,
        ),
      ),
    );
  };
  draw(current);
  return group;
}

const TEN = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, text: String(i + 1) }));

/** 1 to 10, one tap. */
export function ratingPicker(label: string, current: number | undefined, onPick: (rating: number) => void): HTMLElement {
  return segmented(label, TEN, current, onPick);
}

/** − n +, starting blank when nothing is logged. */
export function counter(label: string, current: number | undefined, onStep: (by: number) => void): HTMLElement {
  const shown = h("output", { class: "counter-value", "aria-label": label }, current === undefined ? "–" : String(current));
  return h(
    "div",
    { class: "counter" },
    button(t("inputs.one-less", { label }), () => onStep(-1), { icon: Minus, iconOnly: true, className: "icon-button" }),
    shown,
    button(t("inputs.one-more", { label }), () => onStep(1), { icon: Plus, iconOnly: true, className: "icon-button" }),
  );
}

/** A column of larger choices, each with a short line on what it means; the picked one pressed. */
export function choices<V extends string>(label: string, options: readonly { value: V; text: string; detail?: string }[], current: V | undefined, onPick: (value: V) => void): HTMLElement {
  const group = h("div", { class: "segmented choices", role: "group", "aria-label": label });
  const draw = (picked: V | undefined) =>
    group.replaceChildren(
      ...options.map((o) =>
        h(
          "button",
          { type: "button", class: "segment choice", "aria-pressed": String(o.value === picked), onclick: () => (draw(o.value), onPick(o.value)) },
          h("span", { class: "choice-text" }, o.text),
          o.detail ? h("span", { class: "choice-detail" }, o.detail) : null,
        ),
      ),
    );
  draw(current);
  return group;
}
