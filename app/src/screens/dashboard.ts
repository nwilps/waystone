/**
 * The home screen (ADR-0015): the title, today's check-in with this week's
 * plain counts (ADR-0010), the countdown to the next meeting, a memory of
 * the day (ADR-0024), the day's Signals and tasks, and the check-in
 * calendar, each on a panel (docs/design/visual-pass.md). Settings, the Past
 * view and Add task open as dialogs.
 *
 * A fresh install opens here too (ADR-0017). Until the first meeting (the
 * onboarding, ADR-0012) is finished, the check-in, Signals, tasks
 * and the calendar are empty, Add task is hidden, and the countdown's place
 * holds the button that starts the first meeting, or carries on with it at
 * the step it was left on.
 *
 * While a date is previewed (ADR-0031) the dashboard shows that day, says so
 * under the title, and only looks: nothing starts a meeting, adds a task or
 * logs a check-in, and the data client refuses any write that gets through.
 */
import { ArrowRight, CalendarDays, Eye, History, ListTodo, Settings, SkipForward, Undo2 } from "lucide";
import type { Client } from "../data/client.ts";
import { devButton } from "../dev/dev-menu.ts"; // DEV-TOOLS (ADR-0022): temporary.
import type { Meeting, Onboarding } from "../data/types.ts";
import { copyFrom } from "../logic/copy.ts";
import { meetingStatus, meetingWords, type MeetingSlot, type MeetingStatus } from "../logic/meetings.ts";
import { backupWords } from "../logic/notices.ts";
import { currentDay, isPreviewing, setPreviewDate } from "../logic/today.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, h, icon, longDay, note } from "../ui/dom.ts";
import { panel } from "../ui/panel.ts";
import { applyAppearance } from "../ui/theme.ts";
import { title } from "../ui/title.ts";
import { addTaskDialog } from "./add-task.ts";
import { checkInCalendar } from "./calendar.ts";
import { checkInPanel } from "./check-in.ts";
import { renderMeeting, startMeeting } from "./meeting.ts";
import { renderOnboarding } from "./onboarding.ts";
import { memoryOfTheDayCard } from "./memories.ts";
import { pastDialog } from "./past.ts";
import { settingsDialog } from "./settings.ts";

const t = copyFrom("interface/everyday.txt");

let shownDay: string | undefined;

export async function renderDashboard(root: HTMLElement, client: Client): Promise<void> {
  const today = currentDay();
  // The day ends at local midnight (ADR-0016): coming back to the window on a
  // new day shows the new day.
  if (shownDay === undefined) {
    // Only the dashboard itself: a meeting on screen stays where it is.
    window.addEventListener("focus", () => {
      if (shownDay !== currentDay() && root.querySelector(".dashboard") && !document.querySelector("dialog[open]")) void renderDashboard(root, client);
    });
  }
  shownDay = today;
  const previewing = isPreviewing();
  const [meetings, settings, onboarding, skips, backupProblem] = await Promise.all([
    client.listMeetings(),
    client.getSettings(),
    client.getOnboarding(),
    client.listMeetingSkips(),
    client.getBackupProblem(),
  ]);
  applyAppearance(settings.appearance);
  const onboarded = !!onboarding.meeting?.finishedAt;
  // The cards ease in when the dashboard opens, not each time it is drawn again.
  const opening = !root.querySelector(":scope > .dashboard");
  const problem = note();
  const back = () => void renderDashboard(root, client);
  let call: (Node | null)[];
  if (onboarded) {
    const status = meetingStatus(today, meetings, settings.earlyMeetings, skips);
    const open = (meeting: Meeting) => renderMeeting(root, client, meeting, back).catch((e) => problem.say(String(e)));
    const start = async () => {
      if (status.state === "resume") return open(status.meeting);
      try {
        await open((await startMeeting(client, status.slot)).meeting);
      } catch (error) {
        problem.say(String(error));
      }
    };
    call = [
      h("p", { class: "countdown" }, meetingWords(status, today)),
      previewing ? null : meetingButton(status, () => void start()),
      status.state === "missed" && !previewing ? skipForm(client, status.slot, back) : null,
    ];
  } else {
    call = [previewing ? null : firstMeetingButton(onboarding, () => void renderOnboarding(root, client, back).catch((e) => problem.say(String(e))))];
  }

  const todayPanel = checkInPanel({ client, day: today, showCounts: true, onboarded, split: true, onChange: () => void calendar.refresh() });
  const calendar = checkInCalendar({
    client,
    today,
    onboarded,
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
      { class: `dashboard${opening ? " opening" : ""}` },
      // The title's lane across the top: nothing beside it but Next meeting, top right.
      h(
        "header",
        { class: "brand" },
        title(),
        // A failed backup never stops Waystone opening (ADR-0014): it is said here, quietly.
        backupProblem ? h("p", { class: "quiet backup-problem", role: "status" }, backupWords(backupProblem)) : null,
        previewing ? previewNote(today, back) : null,
      ),
      panel(t("dashboard.next-meeting"), [h("div", { class: "meeting-call" }, call), problem.element], { className: "meeting-panel" }),
      // One memory a day, and a way to add one any time (ADR-0024).
      panel(t("dashboard.memory-heading"), memoryOfTheDayCard(client, today), { scroll: true, className: "memory-panel" }),
      panel(t("check-in.signals"), todayPanel.signals, { scroll: true, className: "signals-panel" }),
      panel(t("dashboard.tasks-heading"), todayPanel.tasks, { scroll: true, className: "tasks-panel" }),
      panel(h("h2", { class: "icon-text" }, icon(CalendarDays), longDay(today)), todayPanel.element, { scroll: true, className: "today-panel", label: t("dashboard.today-label") }),
      calendar.element,
      h(
        "nav",
        { class: "pills" },
        // Tasks belong to areas, which the first meeting sets up.
        onboarded && !previewing ? button(t("dashboard.add-task"), () => addTaskDialog(client, today, refreshAll), { icon: ListTodo, className: "pill" }) : null,
        button(t("dashboard.past"), () => pastDialog(client), { icon: History, className: "pill" }),
        button(t("dashboard.settings"), () => settingsDialog(client, today, onboarded, back), { icon: Settings, className: "pill" }),
        devButton(root, client, back), // DEV-TOOLS (ADR-0022): temporary; empty outside dev mode.
      ),
    ),
  );
}

/** Previewing a date (ADR-0031), said quietly under the title, with the way back to today. */
function previewNote(day: string, back: () => void): HTMLElement {
  return h(
    "p",
    { class: "quiet preview-note", role: "status" },
    h("span", { class: "icon-text" }, icon(Eye), t("preview.previewing", { date: longDay(day) })),
    button(t("preview.back-to-today"), () => {
      setPreviewDate(null);
      back();
    }, { icon: Undo2, className: "button quiet" }),
  );
}

/** The first meeting is the onboarding: started from here, and carried on where it was left. */
function firstMeetingButton(onboarding: Onboarding, onClick: () => void): HTMLElement {
  const started = onboarding.meeting !== null && onboarding.steps.length > 0;
  return button(started ? t("dashboard.first-meeting-carry-on") : t("dashboard.first-meeting-start"), onClick, { icon: ArrowRight });
}

/**
 * Skipping a meeting whose days have passed (ADR-0019): it needs a reason,
 * which is kept. Folded away until asked for.
 */
function skipForm(client: Client, slot: MeetingSlot, onSkipped: () => void): HTMLElement {
  const problem = note();
  const why = h("input", { type: "text", class: "wide", "aria-label": t("dashboard.skip-why-label"), placeholder: t("dashboard.skip-why-placeholder") });
  const form = h(
    "form",
    { class: "inline-form skip-form", hidden: true },
    why,
    button(t("dashboard.skip-meeting", { meeting: slot.label }), () => undefined, { icon: SkipForward, type: "submit", className: "button quiet" }),
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!why.value.trim()) return problem.say(t("dashboard.skip-needs-reason"));
    try {
      await client.skipMeeting(slot.kind, slot.periodStart, slot.periodEnd, why.value);
      onSkipped();
    } catch (error) {
      problem.say(String(error));
    }
  });
  const open = button(t("dashboard.skip-it"), () => {
    form.hidden = false;
    open.remove();
    why.focus();
  }, { icon: SkipForward, className: "button quiet" });
  return h("div", { class: "skip" }, open, form, problem.element);
}

function meetingButton(status: MeetingStatus, onClick: () => void): HTMLElement | null {
  if (status.state === "resume") return button(t("dashboard.meeting-carry-on"), onClick, { icon: ArrowRight });
  if (status.state === "missed") return button(t("dashboard.meeting-hold"), onClick, { icon: ArrowRight });
  if (status.state === "due") return button(t("dashboard.meeting-start"), onClick, { icon: ArrowRight });
  // Settings can let the next meeting start before its days, for trying it out.
  return status.earlyAllowed ? button(t("dashboard.meeting-start-early", { meeting: status.slot.label }), onClick, { icon: ArrowRight, className: "button quiet" }) : null;
}
