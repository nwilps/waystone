/**
 * The home screen (ADR-0015): a greeting, today's check-in with this week's
 * plain counts (ADR-0010), the countdown to the next meeting, and the
 * check-in calendar. Settings, the Past view and Add task open as dialogs.
 */
import { CalendarDays, History, ListTodo, Settings } from "lucide";
import type { Client } from "../data/client.ts";
import { describeCountdown, nextMeeting } from "../logic/countdown.ts";
import { localDay } from "../logic/today.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, h, icon, longDay } from "../ui/dom.ts";
import { title } from "../ui/title.ts";
import { addTaskDialog } from "./add-task.ts";
import { checkInCalendar } from "./calendar.ts";
import { checkInPanel } from "./check-in.ts";
import { pastDialog } from "./past.ts";
import { settingsDialog } from "./settings.ts";

let shownDay: string | undefined;

export async function renderDashboard(root: HTMLElement, client: Client): Promise<void> {
  const today = localDay();
  // The day ends at local midnight (ADR-0016): coming back to the window on a
  // new day shows the new day.
  if (shownDay === undefined) {
    window.addEventListener("focus", () => {
      if (shownDay !== localDay() && !document.querySelector("dialog[open]")) void renderDashboard(root, client);
    });
  }
  shownDay = today;
  const profile = await client.getProfile();

  const todayPanel = checkInPanel({ client, day: today, showCounts: true, onChange: () => void calendar.refresh() });
  const calendar = checkInCalendar({
    client,
    today,
    onPick: (day) => {
      const dialog = openDialog(longDay(day), () => {
        void calendar.refresh();
        void todayPanel.refresh();
      });
      dialog.body.append(checkInPanel({ client, day, showCounts: false, onChange: () => void calendar.refresh() }).element);
    },
  });
  const refreshAll = () => {
    void todayPanel.refresh();
    void calendar.refresh();
  };

  root.replaceChildren(
    h(
      "div",
      { class: "dashboard" },
      h(
        "header",
        { class: "top" },
        title(),
        h(
          "nav",
          { class: "tools" },
          button("Add task", () => addTaskDialog(client, today, refreshAll), { icon: ListTodo, className: "button quiet" }),
          button("Past", () => pastDialog(client), { icon: History, className: "button quiet" }),
          button("Settings", () => settingsDialog(client, today, () => void renderDashboard(root, client)), { icon: Settings, className: "button quiet" }),
        ),
      ),
      h("h1", { class: "welcome" }, `Welcome, ${profile.name ?? "friend"}!`),
      h("p", { class: "countdown" }, describeCountdown(nextMeeting(today))),
      h(
        "div",
        { class: "columns" },
        h("section", { class: "today-panel", "aria-label": "Today's check-in" }, h("h2", { class: "icon-text" }, icon(CalendarDays), longDay(today)), todayPanel.element),
        calendar.element,
      ),
    ),
  );
}
