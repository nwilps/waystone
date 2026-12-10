/**
 * One day's check-in: every goal and Signal active that day, with the input
 * that fits its style, grouped by category; and the open tasks. Each entry
 * saves the moment it is made (ADR-0014), as a new row (ADR-0003): changing
 * an answer is a quiet correction, never an edit.
 *
 * Used for today on the dashboard (with this week's plain counts, ADR-0010)
 * and for any past day in the calendar's dialog (without them, ADR-0016).
 * Before the first meeting is finished there is nothing to log yet, so it
 * shows only that, and an empty Signals section.
 */
import { daysOf, weekSpanOf, type Day } from "../../../src/scoring/days.ts";
import type { CheckInValue } from "../../../src/scoring/types.ts";
import type { Client } from "../data/client.ts";
import type { Goal, GoalVersion, Task } from "../data/types.ts";
import { amountFrom, inputKind, quarterKey, sessionDone, stepCount, tasksFor } from "../logic/check-in.ts";
import { describeConfig } from "../logic/styles.ts";
import { activeItems, activeOn, latest } from "../logic/versions.ts";
import { formatWeekCount, weekCount } from "../logic/week-counts.ts";
import { onContextMenu } from "../ui/context-menu.ts";
import { fill, h, longDay, note } from "../ui/dom.ts";
import { counter, ratingPicker, segmented } from "../ui/inputs.ts";

export interface CheckInPanel {
  readonly element: HTMLElement;
  refresh(): Promise<void>;
}

/** The day a weekly rating is kept on: the first day of the week the goal is tracked. */
function weeklyAnchor(goal: Goal, day: Day): Day {
  const week = weekSpanOf(day);
  return daysOf(week).find((d) => activeOn(goal, d)) ?? day;
}

export function checkInPanel(options: { client: Client; day: Day; showCounts: boolean; onboarded?: boolean; onChange?: () => void }): CheckInPanel {
  const { client, day } = options;
  const element = h("div", { class: "check-in" });
  const problem = note();

  const refresh = async () => {
    if (options.onboarded === false) {
      fill(
        element,
        h("p", { class: "quiet" }, "Nothing to log yet. Your goals are set at your first meeting."),
        h("section", { class: "area" }, h("h3", {}, "Signals"), h("p", { class: "quiet" }, "No Signals yet.")),
      );
      return;
    }
    const week = weekSpanOf(day);
    const [categories, goals, signals, tasks, checkIns, ratings] = await Promise.all([
      client.listCategories(),
      client.listGoals(),
      client.listSignals(),
      client.listTasks(),
      client.listCheckIns(week.start, week.end),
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

    const goalRow = (goal: Goal, version: GoalVersion) => {
      const config = version.config;
      const weekly = config.style === "rating" && config.cadence === "weekly";
      const target = weekly ? weeklyAnchor(goal, day) : day;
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
            placeholder: config.style === "qualitative" && config.kind === "concrete" ? config.unit || "amount" : "amount",
            value: value && "amount" in value ? String(value.amount) : "",
          });
          field.addEventListener("change", () => {
            const next = amountFrom(field.value);
            if (next === undefined) problem.say("That needs to be a number.");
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
            segmented("Did a session", [{ value: "yes", text: "Did it" }, { value: "no", text: "Not today" }] as const, done === undefined ? undefined : done ? "yes" : "no", (v) =>
              log(sessionDone(v === "yes", rating)),
            ),
            done ? ratingPicker(`How ${version.name} went`, rating, (r) => log(sessionDone(true, r))) : null,
          );
          break;
        }
        case "rating":
          input = ratingPicker(version.name, value && "rating" in value ? value.rating : undefined, (r) => log({ rating: r }));
          break;
      }
      let count: string | null = null;
      if (options.showCounts) {
        const goalValues = new Map(daysOf(week).flatMap((d) => {
          const v = values.get(`${goal.id} ${d}`);
          return v ? [[d, v] as const] : [];
        }));
        count = formatWeekCount(weekCount(config, goalValues, week));
      }
      const row = h(
        "li",
        { class: value ? "entry logged" : "entry" },
        h("div", { class: "entry-name" }, h("span", {}, version.name), h("span", { class: "entry-detail" }, weekly ? "this week" : describeConfig(config))),
        input,
        count ? h("span", { class: "entry-count" }, count) : null,
      );
      onContextMenu(row, () => (value ? [{ label: "Clear this entry", action: () => void log(null) }] : []));
      return row;
    };

    const taskRow = (task: Task) => {
      const version = task.versions.at(-1)!;
      const done = version.status === "done";
      const box = h("input", { type: "checkbox", checked: done, "aria-label": version.title });
      box.addEventListener("change", () =>
        changed(() =>
          client.saveTaskVersion({
            taskId: task.id,
            title: version.title,
            categoryId: version.categoryId,
            priority: version.priority,
            quarter: version.quarter,
            dueOn: version.dueOn,
            status: box.checked ? "done" : "open",
            doneOn: box.checked ? day : null,
          }),
        ),
      );
      return h("li", { class: done ? "entry logged" : "entry" }, h("label", { class: "task" }, box, h("span", {}, version.title)), version.dueOn ? h("span", { class: "entry-detail" }, `due ${version.dueOn}`) : null);
    };

    const activeGoals = activeItems(goals, day);
    const dayTasks = tasksFor(tasks, day);
    const sections = categories.flatMap((category) => {
      const name = activeOn(category, day)?.name ?? latest(category)?.name ?? "";
      const own = activeGoals.filter((g) => g.version.categoryId === category.id);
      const ownTasks = dayTasks.filter((t) => t.version.categoryId === category.id);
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
    const rated = new Map(ratings.map((r) => [r.signalId, r.rating]));
    const signalRows = activeItems(signals, day).map(({ item, version }) => {
      const rating = rated.get(item.id) ?? undefined;
      const row = h(
        "li",
        { class: rating ? "entry logged" : "entry" },
        h("div", { class: "entry-name" }, h("span", {}, version.name)),
        ratingPicker(version.name, rating, (r) => changed(() => client.rateSignal(item.id, day, r))),
      );
      onContextMenu(row, () => (rating ? [{ label: "Clear this rating", action: () => void changed(() => client.rateSignal(item.id, day, null)) }] : []));
      return row;
    });

    const nothing = sections.length === 0 && signalRows.length === 0;
    const firstStart = goals.map((g) => g.versions[0]?.effectiveOn).filter((d): d is string => !!d && d > day).sort()[0];
    fill(
      element,
      activeGoals.length === 0 && firstStart
        ? h("p", { class: "quiet" }, `Your goals start on ${longDay(firstStart)}.`)
        : nothing
          ? h("p", { class: "quiet" }, "Nothing to log on this day.")
          : null,
      sections,
      signalRows.length > 0 ? h("section", { class: "area" }, h("h3", {}, "Signals"), h("ul", { class: "entries" }, signalRows)) : null,
      problem.element,
    );
  };

  void refresh();
  return { element, refresh };
}

/** Today's tasks' quarter, for a task added from the dashboard. */
export const taskQuarter = (today: Day, dueOn: Day | null) => quarterKey(dueOn && dueOn > today ? dueOn : today);
