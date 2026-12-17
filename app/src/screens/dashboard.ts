/**
 * The home screen (ADR-0015): the title, today's check-in with this week's
 * plain counts (ADR-0010), the countdown to the next meeting, a memory of
 * the day (ADR-0024), the day's Signals and tasks, and the check-in
 * calendar, each on a panel (docs/design/visual-pass.md). Settings and the
 * Past view open as dialogs, from two icons at the bottom right (Past greyed
 * out for now); the plus on the memory and Tasks panels opens the dialog that
 * adds one, and the Signals panel's opens a small field under its heading.
 * Between a meeting and the day its plan begins, a small note in the corner
 * of Today says when it does.
 *
 * A fresh install opens here too (ADR-0017). Until the first meeting (the
 * onboarding, ADR-0012) is finished, the check-in, Signals, tasks
 * and the calendar are empty, Signals and Tasks have no plus, and the countdown's place
 * holds the button that starts the first meeting, or carries on with it at
 * the step it was left on.
 *
 * While a date is previewed (ADR-0031, dev mode only) the dashboard shows that
 * day, says so under the title, and only looks: nothing starts a meeting, adds anything or
 * logs a check-in, and the data client refuses any write that gets through.
 */
import { ArrowRight, CalendarDays, History, Settings, SkipForward } from "lucide";
import type { Client } from "../data/client.ts";
import { devButton } from "../dev/dev-menu.ts"; // DEV-TOOLS (ADR-0022): temporary.
import { previewNote } from "../dev/preview.ts"; // DEV-TOOLS (ADR-0031): temporary.
import type { Meeting, Onboarding } from "../data/types.ts";
import { copyFrom } from "../logic/copy.ts";
import { meetingStatus, meetingWords, planAhead, type MeetingSlot, type MeetingStatus } from "../logic/meetings.ts";
import { backupWords } from "../logic/notices.ts";
import { currentDay, isPreviewing } from "../logic/today.ts";
import { openDialog } from "../ui/dialog.ts";
import { longDate, shortDayMonth } from "../logic/dates-format.ts";
import { longDateElement } from "../ui/dates.ts";
import { button, h, icon, note } from "../ui/dom.ts";
import { panel } from "../ui/panel.ts";
import { applyAppearance } from "../ui/theme.ts";
import { title } from "../ui/title.ts";
import { signalAdder } from "./add-signal.ts";
import { addTaskDialog } from "./add-task.ts";
import { checkInCalendar } from "./calendar.ts";
import { checkInPanel } from "./check-in.ts";
import { renderMeeting, startMeeting } from "./meeting.ts";
import { renderOnboarding } from "./onboarding.ts";
import { addMemoryDialog, memoryOfTheDayCard } from "./memories.ts";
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
      const dialog = openDialog(longDate(day), () => {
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
  const memory = memoryOfTheDayCard(client, today);
  // Adding needs the first meeting's areas (tasks) or its end (Signals); a memory can be added any time. Never while previewing.
  const adding = onboarded && !previewing;
  // The Signals panel's plus gives way to a small field under its heading.
  const adder = adding ? signalAdder(client, today, refreshAll) : null;
  const signalsTitle = h("h3", { class: "panel-title" }, t("check-in.signals"));
  const signalsPanel = panel(adder ? h("header", { class: "panel-header" }, signalsTitle, adder.plus) : signalsTitle, [adder?.slot ?? null, todayPanel.signals], {
    scroll: true,
    className: "signals-panel",
    label: t("check-in.signals"),
  });
  // A plan made at a meeting and not yet begun: when it begins, in Today's corner.
  const ahead = onboarded ? planAhead(meetings, today) : null;
  const aheadNote = ahead
    ? h("p", { class: "panel-note" }, ahead.first ? t("dashboard.quarter-begins", { date: shortDayMonth(ahead.start) }) : t("dashboard.plan-begins", { date: shortDayMonth(ahead.start) }))
    : null;

  root.replaceChildren(
    h(
      "div",
      { class: `dashboard${opening ? " opening" : ""}` },
      // The title's lane across the top, with nothing beside it.
      h(
        "header",
        { class: "brand" },
        title(),
        // A failed backup never stops Waystone opening (ADR-0014): it is said here, quietly.
        backupProblem ? h("p", { class: "quiet backup-problem", role: "status" }, backupWords(backupProblem)) : null,
        import.meta.env.DEV ? previewNote(back) : null, // DEV-TOOLS (ADR-0031): temporary; nothing unless previewing.
      ),
      // Down the left: Next meeting, the memory, Signals. Then Today, Tasks and the quarter.
      panel(t("dashboard.next-meeting"), [h("div", { class: "meeting-call" }, call), problem.element], { className: "meeting-panel" }),
      // One memory a day, and a way to add one any time (ADR-0024).
      // It never scrolls: the card grows to hold the whole memory.
      panel(t("dashboard.memory-heading"), memory.element, {
        className: "memory-panel",
        plus: previewing ? null : { label: t("memories.add"), onClick: () => addMemoryDialog(client, today, () => void memory.refresh()) },
      }),
      signalsPanel,
      panel(
        h("header", { class: "panel-header" }, h("h2", { class: "icon-text" }, icon(CalendarDays), longDateElement(today)), aheadNote),
        todayPanel.element,
        { scroll: true, className: "today-panel", label: t("dashboard.today-label") },
      ),
      panel(t("dashboard.tasks-heading"), todayPanel.tasks, {
        scroll: true,
        className: "tasks-panel",
        plus: adding ? { label: t("dashboard.add-task"), onClick: () => void addTaskDialog(client, today, refreshAll) } : null,
      }),
      calendar.element,
      // Past and Settings, icons only, on a row of their own at the bottom right.
      h(
        "nav",
        { class: "pills" },
        // Greyed out for now: the Past view is still to be designed.
        h("button", { type: "button", class: "pill", title: t("dashboard.past"), "aria-label": t("dashboard.past"), disabled: true }, icon(History)),
        button(t("dashboard.settings"), () => settingsDialog(client, today, onboarded, back), { icon: Settings, iconOnly: true, className: "pill" }),
        devButton(root, client, back), // DEV-TOOLS (ADR-0022): temporary; empty outside dev mode.
      ),
    ),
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
