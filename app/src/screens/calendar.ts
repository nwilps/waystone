/**
 * The check-in calendar (ADR-0015): each day fully logged, partly logged or
 * empty, never a score. Clicking a past day or today opens its check-in.
 * Before the first meeting is finished there is nothing to log: every day
 * shows empty and none opens.
 */
import { ChevronLeft, ChevronRight } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { dayState, gridSpan, logged, monthGrid, shiftMonth, type DayState } from "../logic/calendar.ts";
import { button, fill, h, longDay, monthName } from "../ui/dom.ts";

const STATE_WORDS: Readonly<Record<DayState, string>> = {
  full: "fully logged",
  partial: "partly logged",
  empty: "nothing logged",
  "nothing-to-log": "nothing to log",
  future: "still to come",
};

export function checkInCalendar(options: { client: Client; today: Day; onboarded: boolean; onPick: (day: Day) => void }) {
  const { client, today } = options;
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7));
  const element = h("section", { class: "calendar", "aria-label": "Check-in calendar" });

  const refresh = async () => {
    const span = gridSpan(year, month);
    const [goals, signals, checkIns, ratings] = options.onboarded
      ? await Promise.all([client.listGoals(), client.listSignals(), client.listCheckIns(span.start, span.end), client.listSignalRatings(span.start, span.end)])
      : [[], [], [], []];
    const log = logged(checkIns, ratings);
    const move = (by: number) => {
      [year, month] = shiftMonth(year, month, by);
      void refresh();
    };
    const cell = (day: Day | null) => {
      if (day === null) return h("span", { class: "day blank" });
      const state = dayState(day, today, goals, signals, log);
      const label = `${longDay(day)}: ${STATE_WORDS[state]}`;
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
    fill(
      element,
      h(
        "header",
        { class: "calendar-header" },
        button("Earlier month", () => move(-1), { icon: ChevronLeft, iconOnly: true, className: "icon-button" }),
        h("h2", {}, `${monthName(month)} ${year}`),
        button("Later month", () => move(1), { icon: ChevronRight, iconOnly: true, className: "icon-button" }),
      ),
      h(
        "div",
        { class: "calendar-grid", role: "grid" },
        ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => h("span", { class: "weekday" }, d)),
        monthGrid(year, month).flat().map(cell),
      ),
    );
  };

  void refresh();
  return { element, refresh };
}
