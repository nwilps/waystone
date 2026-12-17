/**
 * Adding a task between meetings (ADR-0011), as small as the memory's
 * dialog: its words, its area and an optional due date; no date means the
 * end of the quarter. It starts at Low priority, changed in Settings ▸
 * Goals. It is scored in the quarter it's due, or this one.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { copyFrom } from "../logic/copy.ts";
import { activeItems } from "../logic/versions.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, h, note } from "../ui/dom.ts";
import { dropdown } from "../ui/dropdown.ts";
import { taskQuarter } from "./check-in.ts";

const t = copyFrom("interface/everyday.txt");
const shared = copyFrom("interface/shared.txt");
const onboarding = copyFrom("interface/onboarding.txt");

export async function addTaskDialog(client: Client, today: Day, onAdded: () => void): Promise<void> {
  const areas = activeItems(await client.listCategories(), today);
  const dialog = openDialog(null);
  if (areas.length === 0) {
    dialog.body.append(h("p", { class: "small-form" }, t("add-task.no-areas")));
    return;
  }
  const problem = note();
  const name = h("input", { type: "text", class: "wide", "aria-label": shared("goal-form.name"), placeholder: shared("goal-form.name-placeholder") });
  const area = h("select", { "aria-label": shared("goal-form.area") }, areas.map(({ item, version }) => h("option", { value: item.id }, version.name)));
  const due = h("input", { type: "date", "aria-label": shared("goal-form.due") });
  const form = h(
    "form",
    { class: "small-form task-form" },
    name,
    h("div", { class: "field" }, dropdown(area), h("label", { class: "field" }, shared("goal-form.due") + " ", due)),
    h("p", { class: "quiet" }, onboarding("area-goals.done-default")),
    h("div", { class: "small-form-foot" }, button(t("add-task.save"), () => undefined, { type: "submit", className: "button onward" })),
    problem.element,
  );
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!name.value.trim()) return problem.say(shared("goal-form.no-name"));
    try {
      const dueOn = due.value || null;
      await client.saveTaskVersion({ taskId: null, addedOn: today, title: name.value.trim(), categoryId: area.value, priority: "Low", quarter: taskQuarter(today, dueOn), dueOn, status: "open" });
      dialog.close();
      onAdded();
    } catch (error) {
      problem.say(String(error));
    }
  });
  dialog.body.append(form);
  queueMicrotask(() => name.focus());
}
