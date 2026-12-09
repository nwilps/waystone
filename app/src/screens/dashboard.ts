/**
 * The home screen (ADR-0015): a greeting, today's check-in with this week's
 * plain counts (ADR-0010), the countdown to the next meeting, and the
 * check-in calendar. Settings, the Past view and Add task open as dialogs.
 */
import { ArrowRight, CalendarDays, History, ListTodo, Settings } from "lucide";
import type { Client } from "../data/client.ts";
import type { Meeting } from "../data/types.ts";
import { meetingStatus, meetingWords, type MeetingStatus } from "../logic/meetings.ts";
import { localDay } from "../logic/today.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, h, icon, longDay, note } from "../ui/dom.ts";
import { title } from "../ui/title.ts";
import { addTaskDialog } from "./add-task.ts";
import { checkInCalendar } from "./calendar.ts";
import { checkInPanel } from "./check-in.ts";
import { renderMeeting, startMeeting } from "./meeting.ts";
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
  const [profile, meetings, settings] = await Promise.all([client.getProfile(), client.listMeetings(), client.getSettings()]);
  const status = meetingStatus(today, meetings, settings.earlyMeetings);
  const problem = note();
  const back = () => void renderDashboard(root, client);
  const open = (meeting: Meeting) => renderMeeting(root, client, meeting, back).catch((e) => problem.say(String(e)));
  const start = async () => {
    if (status.state === "resume") return open(status.meeting);
    try {
      await open((await startMeeting(client, status.slot)).meeting);
    } catch (error) {
      problem.say(String(error));
    }
  };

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
      h(
        "div",
        { class: "meeting-call" },
        h("p", { class: "countdown" }, meetingWords(status, today)),
        meetingButton(status, () => void start()),
        problem.element,
      ),
      h(
        "div",
        { class: "columns" },
        h("section", { class: "today-panel", "aria-label": "Today's check-in" }, h("h2", { class: "icon-text" }, icon(CalendarDays), longDay(today)), todayPanel.element),
        calendar.element,
      ),
    ),
  );
}

function meetingButton(status: MeetingStatus, onClick: () => void): HTMLElement | null {
  if (status.state === "resume") return button("Carry on with the meeting", onClick, { icon: ArrowRight });
  if (status.state === "due") return button("Start the meeting", onClick, { icon: ArrowRight });
  // Settings can let the next meeting start before its days, for trying it out.
  return status.earlyAllowed ? button(`Start the ${status.slot.label} meeting early`, onClick, { icon: ArrowRight, className: "button quiet" }) : null;
}
