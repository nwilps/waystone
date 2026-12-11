/**
 * The home screen (ADR-0015): a greeting, today's check-in with this week's
 * plain counts (ADR-0010), the countdown to the next meeting, a memory of
 * the day (ADR-0024), and the check-in calendar. Settings, the Past view and Add task open as dialogs.
 *
 * A fresh install opens here too (ADR-0017). Until the first meeting (the
 * onboarding, ADR-0012) is finished, the greeting has no name, the check-in
 * and the calendar are empty, Add task is hidden, and the countdown's place
 * holds the button that starts the first meeting, or carries on with it at
 * the step it was left on.
 */
import { ArrowRight, CalendarDays, History, ListTodo, Settings, SkipForward } from "lucide";
import type { Client } from "../data/client.ts";
import { devButton } from "../dev/dev-menu.ts"; // DEV-TOOLS (ADR-0022): temporary.
import type { Meeting, Onboarding } from "../data/types.ts";
import { meetingStatus, meetingWords, type MeetingSlot, type MeetingStatus } from "../logic/meetings.ts";
import { backupWords } from "../logic/notices.ts";
import { localDay } from "../logic/today.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, h, icon, longDay, note } from "../ui/dom.ts";
import { title } from "../ui/title.ts";
import { addTaskDialog } from "./add-task.ts";
import { checkInCalendar } from "./calendar.ts";
import { checkInPanel } from "./check-in.ts";
import { renderMeeting, startMeeting } from "./meeting.ts";
import { renderOnboarding } from "./onboarding.ts";
import { memoryOfTheDayCard } from "./memories.ts";
import { pastDialog } from "./past.ts";
import { settingsDialog } from "./settings.ts";

let shownDay: string | undefined;

export async function renderDashboard(root: HTMLElement, client: Client): Promise<void> {
  const today = localDay();
  // The day ends at local midnight (ADR-0016): coming back to the window on a
  // new day shows the new day.
  if (shownDay === undefined) {
    // Only the dashboard itself: a meeting on screen stays where it is.
    window.addEventListener("focus", () => {
      if (shownDay !== localDay() && root.querySelector(".dashboard") && !document.querySelector("dialog[open]")) void renderDashboard(root, client);
    });
  }
  shownDay = today;
  const [profile, meetings, settings, onboarding, skips, backupProblem] = await Promise.all([
    client.getProfile(),
    client.listMeetings(),
    client.getSettings(),
    client.getOnboarding(),
    client.listMeetingSkips(),
    client.getBackupProblem(),
  ]);
  const onboarded = !!onboarding.meeting?.finishedAt;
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
      meetingButton(status, () => void start()),
      status.state === "missed" ? skipForm(client, status.slot, back) : null,
    ];
  } else {
    call = [firstMeetingButton(onboarding, () => void renderOnboarding(root, client, back).catch((e) => problem.say(String(e))))];
  }

  const todayPanel = checkInPanel({ client, day: today, showCounts: true, onboarded, onChange: () => void calendar.refresh() });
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
      { class: "dashboard" },
      h(
        "header",
        { class: "top" },
        title(),
        h(
          "nav",
          { class: "tools" },
          // Tasks belong to areas, which the first meeting sets up.
          onboarded ? button("Add task", () => addTaskDialog(client, today, refreshAll), { icon: ListTodo, className: "button quiet" }) : null,
          button("Past", () => pastDialog(client), { icon: History, className: "button quiet" }),
          button("Settings", () => settingsDialog(client, today, onboarded, back), { icon: Settings, className: "button quiet" }),
          devButton(root, client, back), // DEV-TOOLS (ADR-0022): temporary; empty outside dev mode.
        ),
      ),
      h("h1", { class: "welcome" }, onboarded ? `Welcome, ${profile.name ?? "friend"}!` : "Welcome!"),
      h("div", { class: "meeting-call" }, call, problem.element),
      // A failed backup never stops Waystone opening (ADR-0014): it is said here, quietly.
      backupProblem ? h("p", { class: "quiet backup-problem", role: "status" }, backupWords(backupProblem)) : null,
      // One memory a day, and a way to add one any time (ADR-0024).
      memoryOfTheDayCard(client, today),
      h(
        "div",
        { class: "columns" },
        h("section", { class: "today-panel", "aria-label": "Today's check-in" }, h("h2", { class: "icon-text" }, icon(CalendarDays), longDay(today)), todayPanel.element),
        calendar.element,
      ),
    ),
  );
}

/** The first meeting is the onboarding: started from here, and carried on where it was left. */
function firstMeetingButton(onboarding: Onboarding, onClick: () => void): HTMLElement {
  const started = onboarding.meeting !== null && onboarding.steps.length > 0;
  return button(started ? "Carry on with your first meeting" : "Start your first meeting", onClick, { icon: ArrowRight });
}

/**
 * Skipping a meeting whose days have passed (ADR-0019): it needs a reason,
 * which is kept. Folded away until asked for.
 */
function skipForm(client: Client, slot: MeetingSlot, onSkipped: () => void): HTMLElement {
  const problem = note();
  const why = h("input", { type: "text", class: "wide", "aria-label": "Why skip it", placeholder: "Why skip it? (it's kept with your history)" });
  const form = h(
    "form",
    { class: "inline-form skip-form", hidden: true },
    why,
    button(`Skip the ${slot.label} meeting`, () => undefined, { icon: SkipForward, type: "submit", className: "button quiet" }),
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!why.value.trim()) return problem.say("Say why, so the record shows it.");
    try {
      await client.skipMeeting(slot.kind, slot.periodStart, slot.periodEnd, why.value);
      onSkipped();
    } catch (error) {
      problem.say(String(error));
    }
  });
  const open = button("Skip it", () => {
    form.hidden = false;
    open.remove();
    why.focus();
  }, { icon: SkipForward, className: "button quiet" });
  return h("div", { class: "skip" }, open, form, problem.element);
}

function meetingButton(status: MeetingStatus, onClick: () => void): HTMLElement | null {
  if (status.state === "resume") return button("Carry on with the meeting", onClick, { icon: ArrowRight });
  if (status.state === "missed") return button("Hold it now", onClick, { icon: ArrowRight });
  if (status.state === "due") return button("Start the meeting", onClick, { icon: ArrowRight });
  // Settings can let the next meeting start before its days, for trying it out.
  return status.earlyAllowed ? button(`Start the ${status.slot.label} meeting early`, onClick, { icon: ArrowRight, className: "button quiet" }) : null;
}
