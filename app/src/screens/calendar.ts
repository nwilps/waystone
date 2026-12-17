/**
 * The check-in calendar (ADR-0015): each day fully logged, partly logged or
 * empty, never a score. Clicking a past day or today opens its check-in.
 * Before the first meeting is finished there is nothing to log: every day
 * shows empty and none opens.
 *
 * On the dashboard it is one tall card: the three months of the current
 * quarter flowing one into the next, each month's name a light divider. The
 * arrows move a quarter at a time. Its days are as large as the card's width
 * allows and as its height allows for the whole quarter, whichever is less
 * (app.css), so the quarter fits without scrolling.
 */
import { ChevronLeft, ChevronRight } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { dayState, logged, monthGrid, monthsSpan, quarterKey, quarterMonths, type DayState } from "../logic/calendar.ts";
import { copyFrom } from "../logic/copy.ts";
import { quarterLabel } from "../logic/meetings.ts";
import { longDate, monthName } from "../logic/dates-format.ts";
import { button, fill, h } from "../ui/dom.ts";
import { panel } from "../ui/panel.ts";
import { watchSize } from "../ui/sizes.ts";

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
  const move = (by: number) => {
    shift += by;
    void refresh();
  };
  const quarter = h("h2", {});
  const months = h("div", { class: "calendar-months" });
  const header = h(
    "header",
    { class: "calendar-header" },
    button(t("calendar.earlier"), () => move(-1), { icon: ChevronLeft, iconOnly: true, className: "icon-button" }),
    quarter,
    button(t("calendar.later"), () => move(1), { icon: ChevronRight, iconOnly: true, className: "icon-button" }),
  );
  const weekdays = h("div", { class: "calendar-grid calendar-weekdays" });
  const body = h("div", { class: "calendar-body" }, weekdays, months);
  // Its width and height, for its days' and words' size (app.css).
  watchSize(body, "calendar");
  const element = panel(header, body, { scroll: true, className: "calendar", label: t("calendar.label") });

  const refresh = async () => {
    const shown = quarterMonths(today, shift);
    const span = monthsSpan(shown);
    const [goals, signals, checkIns, ratings] = options.onboarded
      ? await Promise.all([client.listGoals(), client.listSignals(), client.listCheckIns(span.start, span.end), client.listSignalRatings(span.start, span.end)])
      : [[], [], [], []];
    const log = logged(checkIns, ratings);
    const words = stateWords();
    const cell = (day: Day | null) => {
      if (day === null) return h("span", { class: "day blank" });
      const state = dayState(day, today, goals, signals, log);
      const label = t("calendar.day-label", { day: longDate(day), state: words[state] });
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
    const [first] = shown;
    quarter.textContent = quarterLabel(quarterKey(first![0], first![1]));
    // One row of weekday names over the whole quarter, as on a paper calendar.
    fill(weekdays, [t("calendar.mon"), t("calendar.tue"), t("calendar.wed"), t("calendar.thu"), t("calendar.fri"), t("calendar.sat"), t("calendar.sun")].map((d) => h("span", { class: "weekday" }, d)));
    const grids = shown.map(([year, month]) => monthGrid(year, month));
    // What the quarter needs in height, for its days' size (app.css).
    body.style.setProperty("--calendar-months", String(shown.length));
    body.style.setProperty("--calendar-quarter-weeks", String(grids.reduce((sum, weeks) => sum + weeks.length, 0)));
    fill(
      months,
      shown.map(([year, month], i) => {
        const weeks = grids[i]!;
        const section = h(
          "section",
          { class: "calendar-month" },
          h("h3", { class: "calendar-month-name" }, `${monthName(month)} ${year}`),
          h("div", { class: "calendar-grid", role: "grid" }, weeks.flat().map(cell)),
        );
        // Its share of any height to spare: one for each week (app.css).
        section.style.setProperty("--calendar-weeks", String(weeks.length));
        return section;
      }),
    );
  };

  void refresh();
  return { element, refresh };
}
