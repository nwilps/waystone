/**
 * Areas, goals and Signals, and every change to them (ADR-0005): renaming an
 * area or changing its level and the weight of its tasks line (ADR-0006,
 * ADR-0011), changing a goal or marking it Elevated, retiring either, and
 * adding new ones.
 *
 * Settings and the meetings share it. Outside a meeting a change is dated
 * from a day the user picks and the reason is optional; at a meeting it takes
 * effect when the next period starts, and every change needs a reason.
 */
import { Pencil, Plus, Square } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import type { Category, CategoryVersion, Goal, GoalVersion, Level, Priority, Signal, VersionStamp } from "../data/types.ts";
import { describeConfig, type StyleChoice } from "../logic/styles.ts";
import { latest } from "../logic/versions.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { segmented } from "../ui/inputs.ts";
import { goalForm, PRIORITIES, type GoalFormResult } from "./goal-form.ts";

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
  const [categories, goals, signals] = await Promise.all([client.listCategories(), client.listGoals(), client.listSignals()]);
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
        quarter: meeting!.planQuarter,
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

  const retireForm = (what: string, onRetire: (reason: string, from: Day) => Promise<unknown>) => {
    const problem = note();
    const reason = h("input", { type: "text", class: "wide", "aria-label": "Why", placeholder: "Why? (it goes in the next report)" });
    const from = h("input", { type: "date", "aria-label": "From", value: today });
    const form = h(
      "form",
      { class: "goal-form" },
      h("p", {}, `Stop ${what}. It stays in your history.`),
      meeting ? null : h("label", { class: "field" }, "From ", from),
      h("label", { class: "field" }, "Why ", reason),
      h("div", { class: "actions" }, button("Cancel", () => slot.replaceChildren(), { className: "button quiet" }), button("Stop", () => undefined, { type: "submit" })),
      problem.element,
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!reason.value.trim()) return problem.say("Say why, so the record shows it.");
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
    const name = h("input", { type: "text", class: "wide", "aria-label": "Area name", value: v.name });
    const from = h("input", { type: "date", "aria-label": "From", value: today });
    const reason = h("input", { type: "text", class: "wide", "aria-label": "Why", placeholder: meeting ? "Why? (it goes in the report)" : "Why? (optional; it goes in the next report)" });
    const form = h(
      "form",
      { class: "goal-form" },
      h("label", { class: "field" }, "Name ", name),
      h("div", { class: "field" }, "Level ", segmented("Level", LEVELS, level, (l) => (level = l))),
      h("div", { class: "field" }, "Its tasks weigh ", segmented("Tasks priority", PRIORITIES, tasks, (p) => (tasks = p))),
      meeting ? null : h("label", { class: "field" }, "From ", from),
      h("label", { class: "field" }, "Why ", reason),
      h("div", { class: "actions" }, button("Cancel", () => slot.replaceChildren(), { className: "button quiet" }), button("Save the change", () => undefined, { type: "submit" })),
      problem.element,
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return problem.say("Give it a name.");
      if (name.value.trim() === v.name && level === v.level && tasks === v.tasksPriority) return slot.replaceChildren();
      if (meeting && !reason.value.trim()) return problem.say("Say why, so the record shows it.");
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
      h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${describeConfig(v.config)}, ${v.priority.toLowerCase()} priority${v.elevated ? ", Elevated" : ""}`)),
      button(`Change ${v.name}`, () =>
        show(goalForm({ categories: areas, editing: v, choices: GOAL_STYLES, dated, whyRequired: !!meeting, submitText: "Save the change", onCancel: () => slot.replaceChildren(), onSubmit: (r) => save(goal.id, r, v) })),
      { icon: Pencil, iconOnly: true, className: "icon-button" }),
      button(`Stop tracking ${v.name}`, () =>
        show(retireForm(`tracking ${v.name}`, (reason, from) => client.saveGoalVersion({ ...v, goalId: goal.id, effectiveOn: from, retired: true, reason, meetingId: meeting?.id ?? null }))),
      { icon: Square, iconOnly: true, className: "icon-button" }),
    );
  };

  const signalItem = (signal: Signal) => {
    const v = latest(signal)!;
    return h(
      "li",
      { class: "plan-item" },
      h("span", {}, v.name),
      button(`Stop rating ${v.name}`, () =>
        show(retireForm(`rating ${v.name}`, (reason, from) => client.saveSignalVersion({ signalId: signal.id, name: v.name, effectiveOn: from, retired: true, reason, meetingId: meeting?.id ?? null }))),
      { icon: Square, iconOnly: true, className: "icon-button" }),
    );
  };

  const areaName = h("input", { type: "text", "aria-label": "New area", placeholder: "New area" });
  const areaWhy = meeting ? h("input", { type: "text", "aria-label": "Why add it", placeholder: "Why?" }) : null;
  const areaProblem = note();
  const addArea = h("form", { class: "inline-form" }, areaName, areaWhy, button("Add area", () => undefined, { icon: Plus, type: "submit", className: "button quiet" }), areaProblem.element);
  addArea.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!areaName.value.trim()) return;
    if (areaWhy && !areaWhy.value.trim()) return areaProblem.say("Say why, so the record shows it.");
    try {
      await client.saveCategoryVersion({ categoryId: null, name: areaName.value, level: "Important", ...stamp({ reason: areaWhy?.value.trim() }) });
      redraw();
    } catch (error) {
      areaProblem.say(String(error));
    }
  });

  const area = (category: Category) => {
    const v = latest(category)!;
    const own = live(goals).filter((g) => latest(g)!.categoryId === category.id);
    return h(
      "div",
      { class: "plan-area" },
      h(
        "h4",
        { class: "plan-item" },
        h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${v.level}, tasks weigh ${v.tasksPriority.toLowerCase()}`)),
        button(`Change ${v.name}`, () => show(areaForm(category, v)), { icon: Pencil, iconOnly: true, className: "icon-button" }),
        button(`Retire ${v.name}`, () =>
          show(retireForm(`the area ${v.name}`, (reason, from) => client.saveCategoryVersion({ categoryId: category.id, name: v.name, level: v.level, tasksPriority: v.tasksPriority, effectiveOn: from, retired: true, reason, meetingId: meeting?.id ?? null }))),
        { icon: Square, iconOnly: true, className: "icon-button" }),
      ),
      h("ul", { class: "plan-list" }, own.map(goalItem)),
    );
  };
  const liveSignals = live(signals);
  const addChoices: StyleChoice[] = meeting ? [...GOAL_STYLES, "task", "signal"] : [...GOAL_STYLES, "signal"];

  fill(
    section,
    h("h3", {}, "Areas, goals and Signals"),
    areas.map(area),
    liveSignals.length > 0 ? h("div", { class: "plan-area" }, h("h4", {}, "Signals"), h("ul", { class: "plan-list" }, liveSignals.map(signalItem))) : null,
    h(
      "div",
      { class: "actions" },
      areas.length > 0
        ? button(meeting ? "Add a goal, task or Signal" : "Add a goal or Signal", () =>
            show(goalForm({ categories: areas, choices: addChoices, dated, whyRequired: !!meeting, submitText: "Add", onCancel: () => slot.replaceChildren(), onSubmit: (r) => save(null, r) })),
          { icon: Plus, className: "button quiet" })
        : null,
      addArea,
    ),
    slot,
  );
}
