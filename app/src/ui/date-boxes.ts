/**
 * A date typed as DD/MM/YYYY in three boxes, with no picker (ADR-0026): the
 * birth date, in the onboarding and in Settings, and a one-off's due date
 * (ADR-0028). Typing moves on to the next box by itself, and anything but
 * digits is let go quietly. The boxes' words are the onboarding's, where
 * they are first seen.
 */
import { birthDateParts } from "../logic/birth-date.ts";
import { copyFrom } from "../logic/copy.ts";
import { h } from "./dom.ts";

const t = copyFrom("interface/onboarding.txt");

export interface DateBoxes {
  readonly element: HTMLElement;
  readonly parts: () => [string, string, string];
  /** Day, month and a four-digit year all typed. */
  readonly whole: () => boolean;
  readonly empty: () => boolean;
}

export function dateBoxes(label: string, value: string | null, onInput: () => void): DateBoxes {
  const start = birthDateParts(value);
  const part = (label: string, placeholder: string, length: number, value: string) =>
    h("input", { type: "text", inputMode: "numeric", class: `date-part date-part-${length}`, "aria-label": label, placeholder, maxLength: length, value });
  const day = part(t("profile.day-label"), t("profile.day-placeholder"), 2, start.day);
  const month = part(t("profile.month-label"), t("profile.month-placeholder"), 2, start.month);
  const year = part(t("profile.year-label"), t("profile.year-placeholder"), 4, start.year);
  for (const [box, onward] of [[day, month], [month, year], [year, null]] as const) {
    box.addEventListener("input", () => {
      box.value = box.value.replace(/\D/g, "");
      if (onward && box.value.length === box.maxLength) onward.focus();
      onInput();
    });
  }
  return {
    element: h("div", { class: "date-parts", role: "group", "aria-label": label }, day, h("span", { class: "quiet" }, "/"), month, h("span", { class: "quiet" }, "/"), year),
    parts: () => [day.value, month.value, year.value],
    whole: () => Boolean(day.value && month.value && year.value.length === 4),
    empty: () => !day.value && !month.value && !year.value,
  };
}
