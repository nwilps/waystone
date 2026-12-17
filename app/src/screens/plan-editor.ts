/**
 * Areas, goals and Signals, and every change to them (ADR-0005): renaming an
 * area or changing its level and the weight of its tasks line (ADR-0006,
 * ADR-0011), changing a goal or marking it Elevated, retiring either, and
 * adding new ones.
 *
 * Settings and the meetings share it. Outside a meeting a change is dated
 * from a day the user picks and the reason is optional; at a meeting it takes
 * effect when the next period starts, and every change needs a reason.
 *
 * A meeting shows it whole. Settings shows one `part` a section: the areas
 * with a field to add one; the goals by area, each area's open tasks under
 * its goals with their priority to change; or the Signals, added with the
 * dashboard's small field (add-signal.ts).
 */
import { Pencil, Plus, Square } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import type { Category, CategoryVersion, Goal, GoalVersion, Level, Priority, Signal, SignalVersion, Task, VersionStamp } from "../data/types.ts";
import { copyFrom } from "../logic/copy.ts";
import { describeConfig, type StyleChoice } from "../logic/styles.ts";
import { nearDate } from "../logic/dates-format.ts";
import { latest } from "../logic/versions.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { dropdown } from "../ui/dropdown.ts";
import { segmented } from "../ui/inputs.ts";
import { signalAdder } from "./add-signal.ts";
import { taskQuarter } from "./check-in.ts";
import { goalForm, PRIORITIES, type GoalFormResult } from "./goal-form.ts";

const t = copyFrom("interface/meetings.txt");
const everyday = copyFrom("interface/everyday.txt");

export type PlanPart = "areas" | "goals" | "signals";

const GOAL_STYLES: readonly StyleChoice[] = ["frequency", "negative-frequency", "concrete", "vague", "rating"];
export const LEVELS: readonly { value: Level; text: string }[] = [
  { value: "Core", text: "Core" },
  { value: "Important", text: "Important" },
  { value: "Light", text: "Light" },
];

export interface PlanEditorOptions {
  readonly client: Client;
  /** Outside a meeting: the day a change takes effect unless another is picked. */
  readonly today: Day;
  /** At a meeting: when its changes take effect, and the quarter new tasks belong to. */
  readonly meeting?: { readonly id: string; readonly planStart: Day; readonly planQuarter: string };
  /** In Settings: the one part shown, under this heading. A meeting shows them all. */
  readonly part?: { readonly show: PlanPart; readonly heading: string };
}

const live = <I extends { readonly versions: readonly VersionStamp[] }>(items: readonly I[]): I[] =>
  items.filter((i) => {
    const v = latest(i);
    return v !== undefined && !v.retired;
  });

export function planEditor(options: PlanEditorOptions): HTMLElement {
  const section = h("section", { class: "settings-section plan-editor" });
  void drawPlan(options, section);
  return section;
}

async function drawPlan(options: PlanEditorOptions, section: HTMLElement): Promise<void> {
  const { client, today, meeting } = options;
  const [categories, goals, signals, tasks] = await Promise.all([client.listCategories(), client.listGoals(), client.listSignals(), options.part?.show === "goals" ? client.listTasks() : []]);
  const areas = live(categories);
  const redraw = () => void drawPlan(options, section);
  const slot = h("div", { class: "form-slot" });
  const show = (form: HTMLElement) => {
    slot.replaceChildren(form);
    slot.scrollIntoView({ block: "nearest" });
  };
  /** When a change takes effect and why: fixed at a meeting, asked for outside one. */
  const dated = meeting ? undefined : { today };
  const stamp = (result: { effectiveOn?: string; reason?: string }) => ({
    effectiveOn: meeting ? meeting.planStart : result.effectiveOn ?? today,
    reason: result.reason ?? null,
    meetingId: meeting?.id ?? null,
  });

  const save = async (goalId: string | null, result: GoalFormResult, current?: GoalVersion) => {
    if (result.choice === "signal") {
      await client.saveSignalVersion({ signalId: null, name: result.name, ...stamp(result) });
    } else if (result.choice === "task") {
      await client.saveTaskVersion({
        taskId: null,
        addedOn: today,
        plannedAt: meeting?.id ?? null,
        title: result.name,
        categoryId: result.categoryId,
        priority: result.priority,
        quarter: meeting ? meeting.planQuarter : taskQuarter(today, result.dueOn ?? null),
        dueOn: result.dueOn ?? null,
        status: "open",
        reason: result.reason ?? null,
      });
    } else {
      await client.saveGoalVersion({
        goalId,
        categoryId: result.categoryId,
        name: result.name,
        priority: result.priority,
        elevated: result.elevated ?? current?.elevated ?? false,
        style: result.config!.style,
        config: result.config!,
        ...stamp(result),
      });
    }
    redraw();
  };

  /** `undated` for a task: it has no day it stops from, only its reason. */
  const retireForm = (what: string, onRetire: (reason: string, from: Day) => Promise<unknown>, undated = false) => {
    const problem = note();
    const reason = h("input", { type: "text", class: "wide", "aria-label": t("common.why"), placeholder: t("plan.why-next-report") });
    const from = h("input", { type: "date", "aria-label": t("plan.from"), value: today });
    const form = h(
      "form",
      { class: "goal-form" },
      h("p", {}, t("plan.stop-what", { what })),
      meeting || undated ? null : h("label", { class: "field" }, t("plan.from") + " ", from),
      h("label", { class: "field" }, t("common.why") + " ", reason),
      h("div", { class: "actions" }, button(t("plan.cancel"), () => slot.replaceChildren(), { className: "button quiet" }), button(t("plan.stop"), () => undefined, { type: "submit" })),
      problem.element,
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!reason.value.trim()) return problem.say(t("common.say-why"));
      try {
        await onRetire(reason.value, meeting ? meeting.planStart : from.value || today);
        redraw();
      } catch (error) {
        problem.say(String(error));
      }
    });
    return form;
  };

  const areaForm = (category: Category, v: CategoryVersion) => {
    const problem = note();
    let level: Level = v.level;
    let tasks: Priority = v.tasksPriority;
    const name = h("input", { type: "text", class: "wide", "aria-label": t("plan.area-name"), value: v.name });
    const from = h("input", { type: "date", "aria-label": t("plan.from"), value: today });
    const reason = h("input", { type: "text", class: "wide", "aria-label": t("common.why"), placeholder: meeting ? t("common.why-in-report") : t("plan.why-optional") });
    const form = h(
      "form",
      { class: "goal-form" },
      h("label", { class: "field" }, t("plan.name") + " ", name),
      h("div", { class: "field" }, t("plan.level") + " ", segmented(t("plan.level"), LEVELS, level, (l) => (level = l))),
      h("div", { class: "field" }, t("plan.tasks-matter") + " ", segmented(t("plan.tasks-priority"), PRIORITIES, tasks, (p) => (tasks = p))),
      meeting ? null : h("label", { class: "field" }, t("plan.from") + " ", from),
      h("label", { class: "field" }, t("common.why") + " ", reason),
      h("div", { class: "actions" }, button(t("plan.cancel"), () => slot.replaceChildren(), { className: "button quiet" }), button(t("plan.save"), () => undefined, { type: "submit" })),
      problem.element,
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return problem.say(t("plan.give-name"));
      if (name.value.trim() === v.name && level === v.level && tasks === v.tasksPriority) return slot.replaceChildren();
      if (meeting && !reason.value.trim()) return problem.say(t("common.say-why"));
      try {
        await client.saveCategoryVersion({ categoryId: category.id, name: name.value, level, tasksPriority: tasks, ...stamp({ effectiveOn: from.value || today, reason: reason.value.trim() || undefined }) });
        redraw();
      } catch (error) {
        problem.say(String(error));
      }
    });
    queueMicrotask(() => name.focus());
    return form;
  };

  const goalItem = (goal: Goal) => {
    const v = latest(goal)!;
    return h(
      "li",
      { class: "plan-item" },
      h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${t("plan.goal-detail", { style: describeConfig(v.config), priority: v.priority.toLowerCase() })}${v.elevated ? t("plan.elevated") : ""}`)),
      button(t("plan.change", { name: v.name }), () =>
        show(goalForm({ categories: areas, editing: v, choices: GOAL_STYLES, dated, whyRequired: !!meeting, submitText: t("plan.save"), onCancel: () => slot.replaceChildren(), onSubmit: (r) => save(goal.id, r, v) })),
      { icon: Pencil, iconOnly: true, className: "icon-button" }),
      button(t("plan.stop-tracking", { name: v.name }), () =>
        show(retireForm(t("plan.what-tracking", { name: v.name }),(reason, from) => client.saveGoalVersion({ ...v, goalId: goal.id, effectiveOn: from, retired: true, reason, meetingId: meeting?.id ?? null }))),
      { icon: Square, iconOnly: true, className: "icon-button" }),
    );
  };

  /** A Signal's new name, dated like an area's change. */
  const signalForm = (signal: Signal, v: SignalVersion) => {
    const problem = note();
    const name = h("input", { type: "text", class: "wide", "aria-label": t("plan.name"), value: v.name });
    const from = h("input", { type: "date", "aria-label": t("plan.from"), value: today });
    const reason = h("input", { type: "text", class: "wide", "aria-label": t("common.why"), placeholder: meeting ? t("common.why-in-report") : t("plan.why-optional") });
    const form = h(
      "form",
      { class: "goal-form" },
      h("label", { class: "field" }, t("plan.name") + " ", name),
      meeting ? null : h("label", { class: "field" }, t("plan.from") + " ", from),
      h("label", { class: "field" }, t("common.why") + " ", reason),
      h("div", { class: "actions" }, button(t("plan.cancel"), () => slot.replaceChildren(), { className: "button quiet" }), button(t("plan.save"), () => undefined, { type: "submit" })),
      problem.element,
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return problem.say(t("plan.give-name"));
      if (name.value.trim() === v.name) return slot.replaceChildren();
      if (meeting && !reason.value.trim()) return problem.say(t("common.say-why"));
      try {
        await client.saveSignalVersion({ signalId: signal.id, name: name.value.trim(), ...stamp({ effectiveOn: from.value || today, reason: reason.value.trim() || undefined }) });
        redraw();
      } catch (error) {
        problem.say(String(error));
      }
    });
    queueMicrotask(() => name.focus());
    return form;
  };

  const signalItem = (signal: Signal) => {
    const v = latest(signal)!;
    return h(
      "li",
      { class: "plan-item" },
      h("span", {}, v.name),
      options.part ? button(t("plan.change", { name: v.name }), () => show(signalForm(signal, v)), { icon: Pencil, iconOnly: true, className: "icon-button" }) : null,
      button(t("plan.stop-rating", { name: v.name }), () =>
        show(retireForm(t("plan.what-rating", { name: v.name }),(reason, from) => client.saveSignalVersion({ signalId: signal.id, name: v.name, effectiveOn: from, retired: true, reason, meetingId: meeting?.id ?? null }))),
      { icon: Square, iconOnly: true, className: "icon-button" }),
    );
  };

  /** An open task: its words, its due date, its priority to change at once, and dropping it, with why. */
  const taskItem = (task: Task) => {
    const v = task.versions.at(-1)!;
    const keep = (change: { priority: Priority } | { status: "dropped"; reason: string }) =>
      client.saveTaskVersion({ taskId: task.id, title: v.title, categoryId: v.categoryId, priority: v.priority, quarter: v.quarter, dueOn: v.dueOn, status: v.status, doneOn: v.doneOn, ...change });
    const priority = h(
      "select",
      { "aria-label": t("plan.task-priority", { name: v.title }) },
      PRIORITIES.map((p) => h("option", { value: p.value, selected: p.value === v.priority }, p.text)),
    );
    priority.addEventListener("change", () => void keep({ priority: priority.value as Priority }).then(redraw, (e) => show(h("p", { class: "note" }, String(e)))));
    return h(
      "li",
      { class: "plan-item plan-task" },
      h("span", {}, v.title, v.dueOn ? h("span", { class: "entry-detail" }, ` ${everyday("check-in.due", { date: nearDate(v.dueOn, today) })}`) : null),
      dropdown(priority),
      button(t("plan.drop-task", { name: v.title }), () =>
        show(retireForm(t("plan.what-task", { name: v.title }), (reason) => keep({ status: "dropped", reason }), true)),
      { icon: Square, iconOnly: true, className: "icon-button" }),
    );
  };

  const areaName = h("input", { type: "text", "aria-label": t("plan.new-area"), placeholder: t("plan.new-area") });
  const areaWhy = meeting ? h("input", { type: "text", "aria-label": t("plan.why-add"), placeholder: t("plan.why-short") }) : null;
  const areaProblem = note();
  const addArea = h("form", { class: "inline-form" }, areaName, areaWhy, button(t("plan.add-area"), () => undefined, { icon: Plus, type: "submit", className: "button quiet" }), areaProblem.element);
  addArea.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!areaName.value.trim()) return;
    if (areaWhy && !areaWhy.value.trim()) return areaProblem.say(t("common.say-why"));
    try {
      await client.saveCategoryVersion({ categoryId: null, name: areaName.value, level: "Important", ...stamp({ reason: areaWhy?.value.trim() }) });
      redraw();
    } catch (error) {
      areaProblem.say(String(error));
    }
  });

  /** An area's name with its level, and its buttons to change or retire it. */
  const areaHeading = (category: Category) => {
    const v = latest(category)!;
    return h(
      "h4",
      { class: "plan-item" },
      h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${t("plan.area-detail", { level: v.level, priority: v.tasksPriority.toLowerCase() })}`)),
      button(t("plan.change", { name: v.name }), () => show(areaForm(category, v)), { icon: Pencil, iconOnly: true, className: "icon-button" }),
      button(t("plan.retire", { name: v.name }), () =>
        show(retireForm(t("plan.what-area", { name: v.name }),(reason, from) => client.saveCategoryVersion({ categoryId: category.id, name: v.name, level: v.level, tasksPriority: v.tasksPriority, effectiveOn: from, retired: true, reason, meetingId: meeting?.id ?? null }))),
      { icon: Square, iconOnly: true, className: "icon-button" }),
    );
  };
  const ownGoals = (category: Category) => live(goals).filter((g) => latest(g)!.categoryId === category.id);
  const openTasks = (category: Category) => tasks.filter((task) => {
    const v = task.versions.at(-1);
    return v !== undefined && v.status === "open" && v.categoryId === category.id;
  });
  const liveSignals = live(signals);
  const addButton = (text: string, choices: readonly StyleChoice[]) =>
    areas.length > 0
      ? button(text, () =>
          show(goalForm({ categories: areas, choices, dated, whyRequired: !!meeting, submitText: t("plan.add-submit"), onCancel: () => slot.replaceChildren(), onSubmit: (r) => save(null, r) })),
        { icon: Plus, className: "button quiet" })
      : null;

  const part = options.part;
  if (part?.show === "areas") {
    fill(section, h("h3", {}, part.heading), areas.map((c) => h("div", { class: "plan-area" }, areaHeading(c))), addArea, slot);
  } else if (part?.show === "goals") {
    fill(
      section,
      h("h3", {}, part.heading),
      areas.map((c) =>
        h("div", { class: "plan-area" }, h("h4", {}, latest(c)!.name), h("ul", { class: "plan-list" }, ownGoals(c).map(goalItem), openTasks(c).map(taskItem))),
      ),
      h("div", { class: "actions" }, addButton(t("plan.add-goal-task"), [...GOAL_STYLES, "task"])),
      slot,
    );
  } else if (part?.show === "signals") {
    // The dashboard's small field: the plus by the heading opens it under it.
    const adder = signalAdder(client, today, redraw);
    fill(
      section,
      h("header", { class: "panel-header" }, h("h3", {}, part.heading), adder.plus),
      adder.slot,
      liveSignals.length > 0 ? h("ul", { class: "plan-list" }, liveSignals.map(signalItem)) : h("p", { class: "quiet" }, everyday("check-in.signals-empty")),
      slot,
    );
  } else {
    fill(
      section,
      h("h3", {}, t("plan.heading")),
      areas.map((c) => h("div", { class: "plan-area" }, areaHeading(c), h("ul", { class: "plan-list" }, ownGoals(c).map(goalItem)))),
      liveSignals.length > 0 ? h("div", { class: "plan-area" }, h("h4", {}, t("plan.signals")), h("ul", { class: "plan-list" }, liveSignals.map(signalItem))) : null,
      h("div", { class: "actions" }, addButton(meeting ? t("plan.add-meeting") : t("plan.add"), meeting ? [...GOAL_STYLES, "task", "signal"] : [...GOAL_STYLES, "signal"]), addArea),
      slot,
    );
  }
}
