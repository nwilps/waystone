/**
 * Adding a task between meetings (ADR-0011), as small as the memory's
 * dialog: its words and an optional due date, typed in the three boxes
 * every date uses; no date means the end of the quarter. It goes in the
 * Tasks area at Low priority (ADR-0038); both are changed in Settings ▸
 * Goals. It is scored in the quarter it's due, or this one.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { parseDueDate } from "../logic/birth-date.ts";
import { taskQuarter } from "../logic/check-in.ts";
import { copyFrom } from "../logic/copy.ts";
import { firstQuarter } from "../logic/onboarding.ts";
import { TASKS_AREA_ID } from "../logic/tasks-area.ts";
import { dateBoxes } from "../ui/date-boxes.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, h, note } from "../ui/dom.ts";

const t = copyFrom("interface/everyday.txt");
const shared = copyFrom("interface/shared.txt");
const onboarding = copyFrom("interface/onboarding.txt");

export function addTaskDialog(client: Client, today: Day, onAdded: () => void): void {
  const dialog = openDialog(null);
  const problem = note();
  const name = h("input", { type: "text", class: "wide", "aria-label": shared("goal-form.name"), placeholder: shared("goal-form.name-placeholder") });
  const fallback = h("p", { class: "quiet" }, onboarding("area-goals.done-default"));
  const due = dateBoxes(shared("goal-form.due"), null, () => {
    fallback.hidden = !due.empty();
    problem.say(null);
  });
  const form = h(
    "form",
    { class: "small-form task-form" },
    name,
    h("div", { class: "field task-due" }, h("span", {}, onboarding("area-goals.done-by")), due.element),
    fallback,
    h("div", { class: "small-form-foot" }, button(t("add-task.save"), () => undefined, { type: "submit", className: "button onward" })),
    problem.element,
  );
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!name.value.trim()) return problem.say(shared("goal-form.no-name"));
    const parsed = parseDueDate(...due.parts());
    if ("problem" in parsed) return problem.say(parsed.problem);
    try {
      const dueOn = parsed.day;
      const first = firstQuarter(await client.listMeetings());
      await client.saveTaskVersion({ taskId: null, addedOn: today, title: name.value.trim(), categoryId: TASKS_AREA_ID, priority: "Low", quarter: taskQuarter(today, dueOn, first), dueOn, status: "open" });
      dialog.close();
      onAdded();
    } catch (error) {
      problem.say(String(error));
    }
  });
  dialog.body.append(form);
  queueMicrotask(() => name.focus());
}
