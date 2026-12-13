/**
 * The long date as DOM, its year a shade dimmer (logic/dates-format.ts has
 * the words): "Sunday, December 13th" and then "2026".
 */
import type { Day } from "../../../src/scoring/days.ts";
import { longDateParts } from "../logic/dates-format.ts";
import { h } from "./dom.ts";

export function longDateElement(day: Day): HTMLElement {
  const { lead, year } = longDateParts(day);
  return h("span", { class: "long-date" }, `${lead} `, h("span", { class: "date-year" }, year));
}
