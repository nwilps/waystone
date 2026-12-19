/**
 * One day's check-in: every goal and Signal active that day, with the input
 * that fits its style, grouped by category; and the open tasks. Each entry
 * saves the moment it is made (ADR-0014), as a new row (ADR-0003): changing
 * an answer is a quiet correction, never an edit.
 *
 * Used for today on the dashboard (with this week's plain counts, ADR-0010)
 * and for any past day in the calendar's dialog (without them, ADR-0016).
 * On the dashboard the Signals and the tasks have panels of their own: with
 * `split`, they go in `signals` and `tasks` instead of under the goals, the
 * tasks done today together under Completed at the bottom. Between the
 * first meeting and the day its plan begins, the dashboard shows that plan's
 * goals greyed out, nothing in them to press.
 * Before the first meeting is finished there is nothing to log yet, so it
 * shows only that, and an empty Signals section.
 */
import { daysOf, monthSpanOf, weekSpanOf, type Day, type Span } from "../../../src/scoring/days.ts";
import type { CheckInValue } from "../../../src/scoring/types.ts";
import type { Client } from "../data/client.ts";
import type { Goal, GoalVersion, Task } from "../data/types.ts";
import { amountFrom, inputKind, quarterKey, sessionDone, stepCount, tasksFor } from "../logic/check-in.ts";
import { copyFrom } from "../logic/copy.ts";
import { longDate, nearDate } from "../logic/dates-format.ts";
import { describeConfig } from "../logic/styles.ts";
import { isTasksArea } from "../logic/tasks-area.ts";
import { isPreviewing } from "../logic/today.ts";
import { activeItems, activeOn, latest } from "../logic/versions.ts";
import { formatWeekCount, weekCount } from "../logic/week-counts.ts";
import { onContextMenu } from "../ui/context-menu.ts";
import { fill, h, note } from "../ui/dom.ts";
import { counter, segmented } from "../ui/inputs.ts";
import { ledGauge } from "../ui/led-gauge.ts";

const t = copyFrom("interface/everyday.txt");
const shared = copyFrom("interface/shared.txt");

export interface CheckInPanel {
  readonly element: HTMLElement;
  /** With `split`: the day's Signals, and its tasks by area. Empty otherwise. */
  readonly signals: HTMLElement;
  readonly tasks: HTMLElement;
  refresh(): Promise<void>;
}

/** The day a weekly or monthly rating is kept on: the first day of the week or month the goal is tracked. */
function ratingAnchor(goal: Goal, span: Span, day: Day): Day {
  return daysOf(span).find((d) => activeOn(goal, d)) ?? day;
}

export function checkInPanel(options: { client: Client; day: Day; showCounts: boolean; onboarded?: boolean; split?: boolean; onChange?: () => void }): CheckInPanel {
  const { client, day } = options;
  const element = h("div", { class: "check-in" });
  const signalsElement = h("div", { class: "check-in" });
  const tasksElement = h("div", { class: "check-in" });
  const problem = note();
  // While a date is previewed (ADR-0031) the check-in only shows; nothing in it can be changed.
  for (const part of [element, signalsElement, tasksElement]) part.inert = isPreviewing();

  const refresh = async () => {
    if (options.onboarded === false) {
      const noSignals = h("p", { class: "quiet" }, t("check-in.no-signals"));
      if (options.split) {
        fill(element, h("p", { class: "quiet" }, t("check-in.nothing-yet")));
        fill(signalsElement, noSignals);
        fill(tasksElement, h("p", { class: "quiet" }, t("check-in.no-tasks")));
      } else fill(element, h("p", { class: "quiet" }, t("check-in.nothing-yet")), h("section", { class: "area" }, h("h3", {}, t("check-in.signals")), noSignals));
      return;
    }
    const week = weekSpanOf(day);
    const month = monthSpanOf(day);
    // The Tasks area too, last: its tasks show under "Generic" (ADR-0038).
    const [categories, goals, signals, tasks, checkIns, ratings] = await Promise.all([
      client.listAllCategories(),
      client.listGoals(),
      client.listSignals(),
      client.listTasks(),
      client.listCheckIns(week.start < month.start ? week.start : month.start, week.end > month.end ? week.end : month.end),
      client.listSignalRatings(day, day),
    ]);
    const values = new Map<string, NonNullable<CheckInValue>>();
    for (const c of checkIns) if (c.value !== null) values.set(`${c.goalId} ${c.day}`, c.value);
    const changed = async (save: () => Promise<unknown>) => {
      try {
        await save();
        problem.say(null);
        await refresh();
        options.onChange?.();
      } catch (error) {
        problem.say(String(error));
      }
    };

    /** Every 1–10 rating is the LED gauge, marked so the keyboard can stay on it once it is drawn again. Delete or Backspace clears it. */
    const gauge = (key: string, label: string, rating: number | undefined, onRate: (rating: number) => void, onClear: () => void) => {
      const element = ledGauge({ label, value: rating ?? null, onChange: onRate, onClear }).element;
      element.dataset.gauge = key;
      return element;
    };

    const goalRow = (goal: Goal, version: GoalVersion, withCount = options.showCounts) => {
      const config = version.config;
      const cadence = config.style === "rating" ? config.cadence : "daily";
      const span = cadence === "monthly" ? month : week;
      const target = cadence === "daily" ? day : ratingAnchor(goal, span, day);
      const value = values.get(`${goal.id} ${target}`);
      const log = (v: CheckInValue) => changed(() => client.logCheckIn(goal.id, target, v));
      let input: HTMLElement;
      switch (inputKind(config)) {
        case "count":
          input = counter(version.name, value && "count" in value ? value.count : undefined, (by) => log(stepCount(value, by)));
          break;
        case "amount": {
          const field = h("input", {
            type: "text",
            inputMode: "decimal",
            class: "amount",
            "aria-label": version.name,
            placeholder: config.style === "qualitative" && config.kind === "concrete" ? config.unit || t("check-in.amount") : t("check-in.amount"),
            value: value && "amount" in value ? String(value.amount) : "",
          });
          field.addEventListener("change", () => {
            const next = amountFrom(field.value);
            if (next === undefined) problem.say(t("check-in.not-a-number"));
            else void log(next);
          });
          input = field;
          break;
        }
        case "session": {
          const done = value && "done" in value ? value.done : undefined;
          const rating = value && "rating" in value ? value.rating : undefined;
          input = h(
            "div",
            { class: "session" },
            segmented(t("check-in.session-label"), [{ value: "yes", text: t("check-in.session-done") }, { value: "no", text: t("check-in.session-not-done") }] as const, done === undefined ? undefined : done ? "yes" : "no", (v) =>
              log(sessionDone(v === "yes", rating)),
            ),
            done ? gauge(`session ${goal.id}`, t("check-in.session-rating", { goal: version.name }), rating, (r) => log(sessionDone(true, r)), () => log(sessionDone(true))) : null,
          );
          break;
        }
        case "rating":
          input = gauge(`goal ${goal.id}`, version.name, value && "rating" in value ? value.rating : undefined, (r) => log({ rating: r }), () => log(null));
          break;
      }
      let count: string | null = null;
      if (withCount) {
        const goalValues = new Map(daysOf(span).flatMap((d) => {
          const v = values.get(`${goal.id} ${d}`);
          return v ? [[d, v] as const] : [];
        }));
        count = formatWeekCount(weekCount(config, goalValues, span));
      }
      const row = h(
        "li",
        { class: value ? "entry logged" : "entry" },
        h("div", { class: "entry-name" }, h("span", {}, version.name), h("span", { class: "entry-detail" }, cadence === "weekly" ? t("check-in.this-week") : cadence === "monthly" ? t("check-in.this-month") : describeConfig(config))),
        input,
        count ? h("span", { class: "entry-count" }, count) : null,
      );
      // A rating is cleared from its gauge, with Delete or Backspace; anything else from this menu.
      if (inputKind(config) !== "rating") onContextMenu(row, () => (value ? [{ label: t("check-in.clear-entry"), action: () => void log(null) }] : []));
      return row;
    };

    // A task is its words: pressing them marks it done, and pressing them again opens it.
    const taskRow = (task: Task) => {
      const version = task.versions.at(-1)!;
      const done = version.status === "done";
      const toggle = h("button", { type: "button", class: "task", role: "checkbox", "aria-checked": String(done), "data-task": task.id }, version.title);
      toggle.addEventListener("click", () =>
        changed(() =>
          client.saveTaskVersion({
            taskId: task.id,
            title: version.title,
            categoryId: version.categoryId,
            priority: version.priority,
            quarter: version.quarter,
            dueOn: version.dueOn,
            status: done ? "open" : "done",
            doneOn: done ? null : day,
          }),
        ),
      );
      return h("li", { class: done ? "entry logged" : "entry" }, toggle, version.dueOn ? h("span", { class: "entry-detail" }, t("check-in.due", { date: nearDate(version.dueOn, day) })) : null);
    };

    const activeGoals = activeItems(goals, day);
    const dayTasks = tasksFor(tasks, day);
    // Each area's goals, and its tasks unless they have a panel of their own.
    const byArea = (goalsToo: boolean, areaTasks: typeof dayTasks) =>
      categories.flatMap((category) => {
        const name = isTasksArea(category.id) ? shared("goal-form.area-generic") : activeOn(category, day)?.name ?? latest(category)?.name ?? "";
        const own = goalsToo ? activeGoals.filter((g) => g.version.categoryId === category.id) : [];
        const ownTasks = areaTasks.filter((t) => t.version.categoryId === category.id);
        if (own.length === 0 && ownTasks.length === 0) return [];
        return [
          h(
            "section",
            { class: "area" },
            h("h3", {}, name),
            h("ul", { class: "entries" }, own.map((g) => goalRow(g.item, g.version)), ownTasks.map((t) => taskRow(t.task))),
          ),
        ];
      });
    const sections = byArea(true, options.split ? [] : dayTasks);
    const rated = new Map(ratings.map((r) => [r.signalId, r.rating]));
    const signalRows = activeItems(signals, day).map(({ item, version }) => {
      const rating = rated.get(item.id) ?? undefined;
      // One line: the name, the gauge, its number.
      const input = gauge(`signal ${item.id}`, version.name, rating, (r) => void changed(() => client.rateSignal(item.id, day, r)), () => void changed(() => client.rateSignal(item.id, day, null)));
      const row = h(
        "li",
        { class: `${rating ? "entry logged" : "entry"} signal-row` },
        h("div", { class: "entry-name" }, h("span", { title: version.name }, version.name)),
        input,
      );
      return row;
    });

    const nothing = sections.length === 0 && (options.split || signalRows.length === 0);
    const firstStart = goals.map((g) => g.versions[0]?.effectiveOn).filter((d): d is string => !!d && d > day).sort()[0];
    // On the dashboard, before the first quarter begins: its goals, greyed out and not yet to be logged.
    const ahead = options.split && activeGoals.length === 0 && firstStart ? activeItems(goals, firstStart) : [];
    const aheadSections = categories.flatMap((category) => {
      const own = ahead.filter((g) => g.version.categoryId === category.id);
      if (own.length === 0) return [];
      return [h("section", { class: "area" }, h("h3", {}, activeOn(category, firstStart!)?.name ?? latest(category)?.name ?? ""), h("ul", { class: "entries" }, own.map((g) => goalRow(g.item, g.version, false))))];
    });
    // A task or a gauge is drawn again once it is marked: the keyboard stays on it, wherever it moved to.
    const parts = [element, signalsElement, tasksElement];
    const focused = parts.some((part) => part.contains(document.activeElement)) ? (document.activeElement as HTMLElement).dataset : undefined;
    const focusedTask = focused?.task;
    const focusedGauge = focused?.gauge;
    fill(
      element,
      aheadSections.length > 0
        ? h("div", { class: "plan-ahead", inert: true }, aheadSections)
        : activeGoals.length === 0 && firstStart
          ? h("p", { class: "quiet" }, t("check-in.goals-start", { date: longDate(firstStart) }))
          : nothing
            ? h("p", { class: "quiet" }, t("check-in.nothing-today"))
            : null,
      sections,
      options.split ? null : signalRows.length > 0 ? h("section", { class: "area" }, h("h3", {}, t("check-in.signals")), h("ul", { class: "entries" }, signalRows)) : null,
      problem.element,
    );
    if (options.split) {
      // On the dashboard, the open tasks by area, then the ones done today together at the bottom.
      const taskSections = byArea(false, dayTasks.filter((t) => t.version.status !== "done"));
      const doneTasks = dayTasks.filter((t) => t.version.status === "done");
      const completed = doneTasks.length > 0 ? h("section", { class: "area tasks-completed" }, h("h3", {}, t("check-in.tasks-completed")), h("ul", { class: "entries" }, doneTasks.map((t) => taskRow(t.task)))) : null;
      fill(signalsElement, signalRows.length > 0 ? h("ul", { class: "entries" }, signalRows) : h("p", { class: "quiet" }, t("check-in.signals-empty")));
      fill(tasksElement, taskSections.length > 0 ? taskSections : h("p", { class: "quiet" }, t("check-in.no-tasks")), completed);
    }
    const find = (selector: string) => parts.map((part) => part.querySelector<HTMLElement>(selector)).find(Boolean);
    if (focusedTask) find(`[data-task="${focusedTask}"]`)?.focus();
    if (focusedGauge) find(`[data-gauge="${focusedGauge}"]`)?.focus();
  };

  void refresh();
  return { element, signals: signalsElement, tasks: tasksElement, refresh };
}

/** Today's tasks' quarter, for a task added from the dashboard. */
export const taskQuarter = (today: Day, dueOn: Day | null) => quarterKey(dueOn && dueOn > today ? dueOn : today);
