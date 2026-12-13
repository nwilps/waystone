/**
 * The check-in calendar (ADR-0015): each day fully logged, partly logged or
 * empty, never a score. Clicking a past day or today opens its check-in.
 * Before the first meeting is finished there is nothing to log: every day
 * shows empty and none opens.
 *
 * On the dashboard it is a tall, thin column: the three months of the
 * current quarter, top to bottom, each on its own card. The arrows move a
 * quarter at a time.
 */
import { ChevronLeft, ChevronRight } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { dayState, logged, monthGrid, monthsSpan, quarterKey, quarterMonths, type DayState } from "../logic/calendar.ts";
import { copyFrom } from "../logic/copy.ts";
import { quarterLabel } from "../logic/meetings.ts";
import { button, fill, h, longDay, monthName } from "../ui/dom.ts";

const t = copyFrom("interface/everyday.txt");

const stateWords = (): Readonly<Record<DayState, string>> => ({
  full: t("calendar.full"),
  partial: t("calendar.partial"),
  empty: t("calendar.empty"),
  "nothing-to-log": t("calendar.nothing-to-log"),
  future: t("calendar.future"),
});

export function checkInCalendar(options: { client: Client; today: Day; onboarded: boolean; onPick: (day: Day) => void }) {
  const { client, today } = options;
  let shift = 0;
  const element = h("section", { class: "calendar", "aria-label": t("calendar.label") });

  const refresh = async () => {
    const months = quarterMonths(today, shift);
    const span = monthsSpan(months);
    const [goals, signals, checkIns, ratings] = options.onboarded
      ? await Promise.all([client.listGoals(), client.listSignals(), client.listCheckIns(span.start, span.end), client.listSignalRatings(span.start, span.end)])
      : [[], [], [], []];
    const log = logged(checkIns, ratings);
    const move = (by: number) => {
      shift += by;
      void refresh();
    };
    const words = stateWords();
    const cell = (day: Day | null) => {
      if (day === null) return h("span", { class: "day blank" });
      const state = dayState(day, today, goals, signals, log);
      const label = t("calendar.day-label", { day: longDay(day), state: words[state] });
      return h(
        "button",
        {
          type: "button",
          class: `day day-${state}${day === today ? " is-today" : ""}`,
          title: label,
          "aria-label": label,
          disabled: state === "future" || !options.onboarded,
          onclick: () => options.onPick(day),
        },
        String(Number(day.slice(8))),
      );
    };
    const weekdays = [t("calendar.mon"), t("calendar.tue"), t("calendar.wed"), t("calendar.thu"), t("calendar.fri"), t("calendar.sat"), t("calendar.sun")];
    const [first] = months;
    fill(
      element,
      h(
        "header",
        { class: "calendar-header" },
        button(t("calendar.earlier"), () => move(-1), { icon: ChevronLeft, iconOnly: true, className: "icon-button" }),
        h("h2", {}, quarterLabel(quarterKey(first![0], first![1]))),
        button(t("calendar.later"), () => move(1), { icon: ChevronRight, iconOnly: true, className: "icon-button" }),
      ),
      h(
        "div",
        { class: "calendar-months" },
        months.map(([year, month]) =>
          h(
            "section",
            { class: "calendar-month panel" },
            h("h3", {}, `${monthName(month)} ${year}`),
            h("div", { class: "calendar-grid", role: "grid" }, weekdays.map((d) => h("span", { class: "weekday" }, d)), monthGrid(year, month).flat().map(cell)),
          ),
        ),
      ),
    );
  };

  void refresh();
  return { element, refresh };
}
