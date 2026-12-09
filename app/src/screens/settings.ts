/**
 * Settings (ADR-0015): your name and birthday, your areas, goals and Signals,
 * and the backups (ADR-0014).
 *
 * Goals change here like anywhere: a dated new version, with a reason the
 * next report will show (ADR-0005). Nothing is deleted; a goal you stop
 * tracking is retired, with why.
 */
import { Pencil, RotateCcw, Square } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import type { Category, Goal, GoalVersion, Signal } from "../data/types.ts";
import { describeConfig, type StyleChoice } from "../logic/styles.ts";
import { latest } from "../logic/versions.ts";
import { openDialog } from "../ui/dialog.ts";
import { autosave, button, fill, h, note } from "../ui/dom.ts";
import { goalForm, type GoalFormResult } from "./goal-form.ts";

const GOAL_STYLES: readonly StyleChoice[] = ["frequency", "negative-frequency", "concrete", "vague", "rating"];

export function settingsDialog(client: Client, today: Day, onChanged: () => void): void {
  const dialog = openDialog("Settings", onChanged);
  const you = h("section", { class: "settings-section" });
  const plan = h("section", { class: "settings-section" });
  const backups = h("section", { class: "settings-section" });
  dialog.body.append(you, plan, backups);
  void drawYou(client, you);
  void drawPlan(client, today, plan);
  void drawBackups(client, backups);
}

async function drawYou(client: Client, section: HTMLElement): Promise<void> {
  const profile = await client.getProfile();
  const problem = note();
  const name = h("input", { type: "text", "aria-label": "Name", value: profile.name ?? "" });
  const birthday = h("input", { type: "date", "aria-label": "Birthday", value: profile.birthday ?? "" });
  const save = autosave(async () => {
    if (!name.value.trim() || !birthday.value) return;
    try {
      await client.setProfile(name.value, birthday.value);
      problem.say(null);
    } catch (error) {
      problem.say(String(error));
    }
  });
  for (const input of [name, birthday]) {
    input.addEventListener("input", () => save.change(undefined));
    input.addEventListener("blur", () => void save.flush());
  }
  fill(section, h("h3", {}, "You"), h("label", { class: "field" }, "Name ", name), h("label", { class: "field" }, "Birthday ", birthday), problem.element);
}

async function drawPlan(client: Client, today: Day, section: HTMLElement): Promise<void> {
  const [categories, goals, signals] = await Promise.all([client.listCategories(), client.listGoals(), client.listSignals()]);
  const live = categories.filter((c) => latest(c) && !latest(c)!.retired);
  const redraw = () => void drawPlan(client, today, section);
  const slot = h("div", { class: "form-slot" });
  const show = (form: HTMLElement) => {
    slot.replaceChildren(form);
    slot.scrollIntoView({ block: "nearest" });
  };

  const save = async (goalId: string | null, result: GoalFormResult, current?: GoalVersion) => {
    if (result.choice === "signal") {
      await client.saveSignalVersion({ signalId: null, name: result.name, effectiveOn: result.effectiveOn ?? today, reason: result.reason ?? null });
    } else {
      await client.saveGoalVersion({
        goalId,
        categoryId: result.categoryId,
        name: result.name,
        priority: result.priority,
        elevated: current?.elevated ?? false,
        style: result.config!.style,
        config: result.config!,
        effectiveOn: result.effectiveOn ?? today,
        reason: result.reason ?? null,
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
      h("p", {}, `Stop tracking ${what}. It stays in your history.`),
      h("label", { class: "field" }, "From ", from),
      h("label", { class: "field" }, "Why ", reason),
      h("div", { class: "actions" }, button("Cancel", () => slot.replaceChildren(), { className: "button quiet" }), button("Stop tracking", () => undefined, { type: "submit" })),
      problem.element,
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!reason.value.trim()) return problem.say("Say why, so the record shows it.");
      try {
        await onRetire(reason.value, from.value || today);
        redraw();
      } catch (error) {
        problem.say(String(error));
      }
    });
    return form;
  };

  const goalItem = (goal: Goal) => {
    const v = latest(goal)!;
    return h(
      "li",
      { class: "plan-item" },
      h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${describeConfig(v.config)}, ${v.priority.toLowerCase()} priority`)),
      button("Change", () =>
        show(goalForm({ categories: live, editing: v, choices: GOAL_STYLES, dated: { today }, submitText: "Save the change", onCancel: () => slot.replaceChildren(), onSubmit: (r) => save(goal.id, r, v) })),
      { icon: Pencil, className: "button quiet" }),
      button("Stop tracking", () =>
        show(retireForm(v.name, (reason, from) => client.saveGoalVersion({ ...v, goalId: goal.id, effectiveOn: from, retired: true, reason, meetingId: null }))),
      { icon: Square, className: "button quiet" }),
    );
  };

  const signalItem = (signal: Signal) => {
    const v = latest(signal)!;
    return h(
      "li",
      { class: "plan-item" },
      h("span", {}, v.name),
      button("Stop rating", () =>
        show(retireForm(v.name, (reason, from) => client.saveSignalVersion({ signalId: signal.id, name: v.name, effectiveOn: from, retired: true, reason }))),
      { icon: Square, className: "button quiet" }),
    );
  };

  const areaName = h("input", { type: "text", "aria-label": "New area", placeholder: "New area" });
  const areaProblem = note();
  const addArea = h("form", { class: "inline-form" }, areaName, button("Add area", () => undefined, { type: "submit", className: "button quiet" }), areaProblem.element);
  addArea.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!areaName.value.trim()) return;
    try {
      await client.saveCategoryVersion({ categoryId: null, name: areaName.value, level: "Important", effectiveOn: today });
      redraw();
    } catch (error) {
      areaProblem.say(String(error));
    }
  });

  const area = (category: Category) => {
    const own = goals.filter((g) => {
      const v = latest(g);
      return v && !v.retired && v.categoryId === category.id;
    });
    return h(
      "div",
      { class: "plan-area" },
      h("h4", {}, latest(category)!.name, h("span", { class: "entry-detail" }, ` ${latest(category)!.level}`)),
      h("ul", { class: "plan-list" }, own.map(goalItem)),
    );
  };
  const liveSignals = signals.filter((s) => latest(s) && !latest(s)!.retired);

  fill(
    section,
    h("h3", {}, "Areas, goals and Signals"),
    live.map(area),
    liveSignals.length > 0 ? h("div", { class: "plan-area" }, h("h4", {}, "Signals"), h("ul", { class: "plan-list" }, liveSignals.map(signalItem))) : null,
    h(
      "div",
      { class: "actions" },
      live.length > 0
        ? button("Add a goal or Signal", () =>
            show(goalForm({ categories: live, choices: [...GOAL_STYLES, "signal"], dated: { today }, submitText: "Add", onCancel: () => slot.replaceChildren(), onSubmit: (r) => save(null, r) })),
          { className: "button quiet" })
        : null,
      addArea,
    ),
    slot,
  );
}

async function drawBackups(client: Client, section: HTMLElement): Promise<void> {
  const list = await client.listBackups();
  const problem = note();
  const kinds = { daily: "Daily copy", "before-update": "Before an update", "before-restore": "Before a restore" } as const;
  const confirm = h("div", { class: "form-slot" });
  const row = (fileName: string, kind: keyof typeof kinds, madeAt: string | null) =>
    h(
      "li",
      { class: "plan-item" },
      h("span", {}, kinds[kind], h("span", { class: "entry-detail" }, ` ${madeAt ? new Date(madeAt).toLocaleString() : fileName}`)),
      button("Restore", () =>
        confirm.replaceChildren(
          h(
            "div",
            { class: "goal-form" },
            h("p", {}, "Restore this copy? Everything entered since it was made will be replaced. The current data is copied aside first, so this can be undone."),
            h(
              "div",
              { class: "actions" },
              button("Cancel", () => confirm.replaceChildren(), { className: "button quiet" }),
              button("Restore", async () => {
                try {
                  await client.restoreBackup(fileName);
                  location.reload();
                } catch (error) {
                  problem.say(String(error));
                }
              }, { icon: RotateCcw }),
            ),
          ),
        ),
      { icon: RotateCcw, className: "button quiet" }),
    );
  fill(
    section,
    h("h3", {}, "Backups"),
    list.length === 0 ? h("p", { class: "quiet" }, "No copies yet. One is made each day you open Waystone.") : h("ul", { class: "plan-list" }, list.map((b) => row(b.fileName, b.kind, b.madeAt))),
    confirm,
    problem.element,
  );
}
