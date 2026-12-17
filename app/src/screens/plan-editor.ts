/**
 * Areas, goals and Signals, and every change to them (ADR-0005): renaming an
 * area or changing its level (ADR-0006), changing a goal (and marking it
 * Elevated, at a meeting), retiring either, and adding new ones.
 *
 * Settings and the meetings share it. In Settings a change takes effect
 * today, and every change to an area or a goal, and retiring one, needs a
 * reason; a Signal is renamed or retired with none (ADR-0036). At a meeting a
 * change takes effect when the next period starts, and every change needs a
 * reason. How much an area's tasks matter is no longer asked: each keeps the
 * one it has.
 *
 * A meeting shows it whole. Settings shows one `part` a section, each with
 * a plus by its heading: the areas; the goals by area, each area's open
 * tasks under its goals with their priority to change, new ones added with
 * the goal cards (goal-cards.ts); or the Signals, added with the dashboard's
 * small field (add-signal.ts). Every row is its name on the left and its
 * buttons on the right; stopping one is the bookmark with a cross. A form
 * opens right under what it changes, with one word to keep it and a small
 * cross to let it go (ADR-0037).
 */
import { BookmarkX, Pencil, Plus, X } from "lucide";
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
import { settingRow } from "../ui/setting-row.ts";
import { signalAdder } from "./add-signal.ts";
import { taskQuarter } from "./check-in.ts";
import { goalComposer } from "./goal-cards.ts";
import { goalForm, PRIORITIES, type GoalFormResult } from "./goal-form.ts";

const t = copyFrom("interface/meetings.txt");
const everyday = copyFrom("interface/everyday.txt");
const shared = copyFrom("interface/shared.txt");

export type PlanPart = "areas" | "goals" | "signals";

const GOAL_STYLES: readonly StyleChoice[] = ["frequency", "negative-frequency", "concrete", "vague", "rating"];
export const LEVELS: readonly { value: Level; text: string }[] = [
  { value: "Core", text: "Core" },
  { value: "Important", text: "Important" },
  { value: "Light", text: "Light" },
];

export interface PlanEditorOptions {
  readonly client: Client;
  /** Outside a meeting: the day a change takes effect. */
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
  // A meeting's Add opens its form at the foot, under the button.
  const slot = h("div", { class: "form-slot" });
  const show = (form: HTMLElement) => {
    close();
    slot.replaceChildren(form);
    slot.scrollIntoView({ block: "nearest" });
  };
  /**
   * Changing or stopping one opens its form right under it, and adding from a
   * heading's plus under the heading. One is open at a time: opening another,
   * its cross, Escape or a press anywhere else lets it go. Pressing the same
   * button again closes it.
   */
  let open: { readonly anchor: HTMLElement; readonly kind: string; readonly holder: HTMLElement } | null = null;
  const outside = (event: PointerEvent) => {
    const target = event.target as Element | null;
    if (!open || !target || open.holder.contains(target) || open.anchor.contains(target) || target.closest(".dropdown-list")) return;
    close();
  };
  const close = () => {
    slot.replaceChildren();
    if (!open) return;
    open.holder.remove();
    open.anchor.classList.remove("is-open");
    open = null;
    document.removeEventListener("pointerdown", outside, true);
  };
  const below = (anchor: HTMLElement, kind: string, form: HTMLElement) => {
    const again = open?.anchor === anchor && open.kind === kind;
    close();
    if (again) return;
    const holder: HTMLElement = h(anchor.tagName === "LI" ? "li" : "div", { class: "plan-inline" }, form);
    // Escape lets it go, and only it: in Settings it would close the dialog too.
    holder.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || (event.target as Element).closest(".dropdown")) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      anchor.querySelector<HTMLElement>("button")?.focus();
    });
    anchor.after(holder);
    anchor.classList.add("is-open");
    open = { anchor, kind, holder };
    document.addEventListener("pointerdown", outside, true);
    holder.scrollIntoView({ block: "nearest" });
  };
  /** Opens `form` under the row or heading the pressed button is in. */
  const openFrom = (event: Event | undefined, kind: string, form: () => HTMLElement) => {
    const anchor = (event?.currentTarget as Element | null)?.closest<HTMLElement>(".plan-item, .panel-header");
    if (anchor) below(anchor, kind, form());
    else show(form());
  };
  /** When a change takes effect: when the next plan starts at a meeting, today outside one. */
  const from = meeting ? meeting.planStart : today;
  const stamp = (reason: string | null | undefined) => ({ effectiveOn: from, reason: reason?.trim() || null, meetingId: meeting?.id ?? null });
  /** A form's foot: a small cross that lets it go, and the one word that keeps it. */
  const actions = (submit: string) =>
    h("div", { class: "actions form-actions" }, button(t("plan.cancel"), close, { icon: X, iconOnly: true, className: "icon-button form-cancel" }), button(submit, () => undefined, { type: "submit" }));
  const whyField = () => h("input", { type: "text", class: "setting-field", "aria-label": t("common.why"), placeholder: meeting ? t("common.why-in-report") : t("plan.why-next-report") });

  const save = async (goalId: string | null, result: GoalFormResult, current?: GoalVersion) => {
    if (result.choice === "signal") {
      await client.saveSignalVersion({ signalId: null, name: result.name, ...stamp(result.reason) });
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
        ...stamp(result.reason),
      });
    }
    redraw();
  };

  /** Stopping one: what stops, and why unless it is a Signal outside a meeting. It stops from `from`. */
  const retireForm = (what: string, onRetire: (reason: string | null) => Promise<unknown>, askWhy = true, submit = t("plan.stop")) => {
    const problem = note();
    const reason = whyField();
    const form = h("form", { class: "goal-form" }, h("p", {}, t("plan.stop-what", { what })), askWhy ? settingRow(t("common.why"), reason, { field: true }) : null, actions(submit), problem.element);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (askWhy && !reason.value.trim()) return problem.say(t("common.say-why"));
      try {
        await onRetire(askWhy ? reason.value.trim() : null);
        redraw();
      } catch (error) {
        problem.say(String(error));
      }
    });
    queueMicrotask(() => (askWhy ? reason : form.querySelector<HTMLButtonElement>("button[type=submit]"))?.focus());
    return form;
  };

  /** An area's name and level, and why: nothing else is asked. */
  const areaForm = (category: Category | null, v: CategoryVersion | null) => {
    const problem = note();
    let level: Level = v?.level ?? "Important";
    const name = h("input", { type: "text", class: "setting-field", "aria-label": t("plan.area-name"), value: v?.name ?? "" });
    const reason = whyField();
    // Adding one outside a meeting asks only its name and level.
    const askWhy = !!v || !!meeting;
    const form = h(
      "form",
      { class: "goal-form" },
      settingRow(t("plan.name"), name, { field: true }),
      settingRow(t("plan.level"), segmented(t("plan.level"), LEVELS, level, (l) => (level = l))),
      askWhy ? settingRow(t("common.why"), reason, { field: true }) : null,
      actions(v || !meeting ? t("plan.save") : t("plan.add-submit")),
      problem.element,
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return problem.say(t("plan.give-name"));
      if (v && name.value.trim() === v.name && level === v.level) return close();
      if (askWhy && !reason.value.trim()) return problem.say(t("common.say-why"));
      try {
        await client.saveCategoryVersion({ categoryId: category?.id ?? null, name: name.value.trim(), level, tasksPriority: v?.tasksPriority, ...stamp(reason.value) });
        redraw();
      } catch (error) {
        problem.say(String(error));
      }
    });
    queueMicrotask(() => name.focus());
    return form;
  };

  /** A row: its name, maybe a dimmed detail, on the left; its buttons on the right. */
  const item = (name: string, detail: string | null, ...buttons: (HTMLElement | null)[]) =>
    h("li", { class: "plan-item" }, h("span", {}, name, detail ? h("span", { class: "entry-detail" }, ` ${detail}`) : null), ...buttons);
  const changeButton = (name: string, form: () => HTMLElement) => button(t("plan.change", { name }), (e) => openFrom(e, "change", form), { icon: Pencil, iconOnly: true, className: "icon-button" });
  const stopButton = (label: string, form: () => HTMLElement) => button(label, (e) => openFrom(e, "stop", form), { icon: BookmarkX, iconOnly: true, className: "icon-button" });

  const goalItem = (goal: Goal) => {
    const v = latest(goal)!;
    return item(
      v.name,
      `${t("plan.goal-detail", { style: describeConfig(v.config), priority: v.priority.toLowerCase() })}${v.elevated ? t("plan.elevated") : ""}`,
      changeButton(v.name, () =>
        goalForm({ categories: areas, editing: v, choices: GOAL_STYLES, whyRequired: true, keepStyle: !meeting, noElevated: !meeting, submitText: t("plan.save"), onCancel: close, onSubmit: (r) => save(goal.id, r, v) }),
      ),
      stopButton(t("plan.stop-tracking", { name: v.name }), () =>
        retireForm(t("plan.what-tracking", { name: v.name }), (reason) => client.saveGoalVersion({ ...v, goalId: goal.id, ...stamp(reason), retired: true })),
      ),
    );
  };

  /** A Signal's new name, from today, and nothing else: no reason is asked (ADR-0036). */
  const signalForm = (signal: Signal, v: SignalVersion) => {
    const problem = note();
    const name = h("input", { type: "text", class: "setting-field", "aria-label": t("plan.name"), value: v.name });
    const form = h("form", { class: "goal-form" }, settingRow(t("plan.name"), name, { field: true }), actions(t("plan.save")), problem.element);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return problem.say(t("plan.give-name"));
      if (name.value.trim() === v.name) return close();
      try {
        await client.saveSignalVersion({ signalId: signal.id, name: name.value.trim(), ...stamp(null) });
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
    return item(
      v.name,
      null,
      options.part ? changeButton(v.name, () => signalForm(signal, v)) : null,
      stopButton(t("plan.stop-rating", { name: v.name }), () =>
        retireForm(t("plan.what-rating", { name: v.name }), (reason) => client.saveSignalVersion({ signalId: signal.id, name: v.name, ...stamp(reason), retired: true }), !!meeting),
      ),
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
    const row = item(
      v.title,
      v.dueOn ? everyday("check-in.due", { date: nearDate(v.dueOn, today) }) : null,
      dropdown(priority),
      stopButton(t("plan.drop-task", { name: v.title }), () => retireForm(t("plan.what-task", { name: v.title }), (reason) => keep({ status: "dropped", reason: reason ?? "" }), true, t("plan.drop"))),
    );
    row.classList.add("plan-task");
    return row;
  };

  // At a meeting: a field to add an area, with why, and its plus.
  const areaName = h("input", { type: "text", "aria-label": t("plan.new-area"), placeholder: t("plan.new-area") });
  const areaWhy = meeting ? h("input", { type: "text", "aria-label": t("plan.why-add"), placeholder: t("plan.why-short") }) : null;
  const areaProblem = note();
  const addArea = h("form", { class: "inline-form" }, areaName, areaWhy, button(t("plan.add-area"), () => undefined, { icon: Plus, iconOnly: true, type: "submit", className: "icon-button" }), areaProblem.element);
  addArea.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!areaName.value.trim()) return;
    if (areaWhy && !areaWhy.value.trim()) return areaProblem.say(t("common.say-why"));
    try {
      await client.saveCategoryVersion({ categoryId: null, name: areaName.value, level: "Important", ...stamp(areaWhy?.value) });
      redraw();
    } catch (error) {
      areaProblem.say(String(error));
    }
  });

  /** An area's name with its level, and its buttons to change or retire it. */
  const areaHeading = (category: Category, tag: "h4" | "li" = "h4") => {
    const v = latest(category)!;
    const row = item(
      v.name,
      v.level,
      changeButton(v.name, () => areaForm(category, v)),
      stopButton(t("plan.retire", { name: v.name }), () =>
        retireForm(t("plan.what-area", { name: v.name }), (reason) => client.saveCategoryVersion({ categoryId: category.id, name: v.name, level: v.level, tasksPriority: v.tasksPriority, ...stamp(reason), retired: true })),
      ),
    );
    if (tag === "li") return row;
    return h("h4", { class: "plan-item" }, ...row.childNodes);
  };
  const ownGoals = (category: Category) => live(goals).filter((g) => latest(g)!.categoryId === category.id);
  const openTasks = (category: Category) => tasks.filter((task) => {
    const v = task.versions.at(-1);
    return v !== undefined && v.status === "open" && v.categoryId === category.id;
  });
  const liveSignals = live(signals);
  const goalFormFor = (choices: readonly StyleChoice[], submitText: string) =>
    goalForm({ categories: areas, choices, whyRequired: !!meeting, noElevated: !meeting, submitText, onCancel: close, onSubmit: (r) => save(null, r) });
  const addButton = (text: string, choices: readonly StyleChoice[]) =>
    areas.length > 0 ? button(text, () => show(goalFormFor(choices, t("plan.add-submit"))), { icon: Plus, className: "button quiet" }) : null;
  /** Settings' plus by a section's heading: what it adds opens under the heading. */
  const heading = (text: string, label: string | null, form: () => HTMLElement) =>
    h("header", { class: "panel-header" }, h("h3", {}, text), label ? button(label, (e) => openFrom(e, "add", form), { icon: Plus, iconOnly: true, className: "panel-plus" }) : null);

  /**
   * Adding a goal or a one-off in Settings: the meeting's six cards, so a goal
   * is added the same way everywhere (goal-cards.ts), with its area above
   * them when there is more than one. It counts from today, at Medium (a
   * one-off at Low, as the dashboard adds it); no reason is asked.
   */
  const goalAdder = () => {
    const area = h("select", { "aria-label": shared("goal-form.area") }, areas.map((c) => h("option", { value: c.id }, latest(c)!.name)));
    return goalComposer({
      lead: areas.length > 1 ? h("div", { class: "setting-group" }, settingRow(shared("goal-form.area"), dropdown(area))) : null,
      foot: { save: t("plan.save"), cancel: t("plan.cancel"), onCancel: close },
      onSave: async (name, made) => {
        if ("task" in made) {
          const dueOn = made.task.dueOn;
          await client.saveTaskVersion({ taskId: null, addedOn: today, plannedAt: null, title: name, categoryId: area.value, priority: "Low", quarter: taskQuarter(today, dueOn), dueOn, status: "open" });
        } else {
          await client.saveGoalVersion({ goalId: null, categoryId: area.value, name, priority: "Medium", elevated: false, style: made.config.style, config: made.config, ...stamp(null) });
        }
        redraw();
      },
    }).form;
  };

  const part = options.part;
  if (part?.show === "areas") {
    fill(
      section,
      heading(part.heading, t("plan.add-area"), () => areaForm(null, null)),
      areas.length > 0 ? h("ul", { class: "plan-list" }, areas.map((c) => areaHeading(c, "li"))) : null,
      slot,
    );
  } else if (part?.show === "goals") {
    fill(
      section,
      heading(part.heading, areas.length > 0 ? t("plan.add-goal-task") : null, goalAdder),
      areas.map((c) =>
        h("div", { class: "plan-area" }, h("h4", {}, latest(c)!.name), h("ul", { class: "plan-list" }, ownGoals(c).map(goalItem), openTasks(c).map(taskItem))),
      ),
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
