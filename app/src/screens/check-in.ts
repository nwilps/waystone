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
 * tasks done today together under Completed at the bottom.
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
import { isPreviewing } from "../logic/today.ts";
import { activeItems, activeOn, latest } from "../logic/versions.ts";
import { formatWeekCount, weekCount } from "../logic/week-counts.ts";
import { onContextMenu } from "../ui/context-menu.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { counter, ratingPicker, segmented } from "../ui/inputs.ts";
import { ledGauge } from "../ui/led-gauge.ts";

const t = copyFrom("interface/everyday.txt");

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
    const [categories, goals, signals, tasks, checkIns, ratings, settings] = await Promise.all([
      client.listCategories(),
      client.listGoals(),
      client.listSignals(),
      client.listTasks(),
      client.listCheckIns(week.start < month.start ? week.start : month.start, week.end > month.end ? week.end : month.end),
      client.listSignalRatings(day, day),
      client.getSettings(),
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
            done ? ratingPicker(t("check-in.session-rating", { goal: version.name }), rating, (r) => log(sessionDone(true, r))) : null,
          );
          break;
        }
        case "rating":
          input = ratingPicker(version.name, value && "rating" in value ? value.rating : undefined, (r) => log({ rating: r }));
          break;
      }
      let count: string | null = null;
      if (options.showCounts) {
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
      onContextMenu(row, () => (value ? [{ label: t("check-in.clear-entry"), action: () => void log(null) }] : []));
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
        const name = activeOn(category, day)?.name ?? latest(category)?.name ?? "";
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
      // On the dashboard, one line: the name, the gauge, its number.
      const input = options.split
        ? ledGauge({ label: version.name, value: rating ?? null, onChange: (r) => void changed(() => client.rateSignal(item.id, day, r)) }).element
        : ratingPicker(version.name, rating, (r) => changed(() => client.rateSignal(item.id, day, r)));
      input.dataset.signal = item.id;
      const row = h(
        "li",
        { class: `${rating ? "entry logged" : "entry"}${options.split ? " signal-row" : ""}` },
        h("div", { class: "entry-name" }, h("span", { title: version.name }, version.name)),
        input,
      );
      onContextMenu(row, () => (rating ? [{ label: t("check-in.clear-rating"), action: () => void changed(() => client.rateSignal(item.id, day, null)) }] : []));
      return row;
    });

    // Signals are offered once, at the first check-in after the first meeting (ADR-0026).
    const offer = options.showCounts && !settings.signalsOffered && activeItems(signals, day).length === 0 ? signalOffer(client, day, !options.split, () => void refresh()) : null;
    const nothing = sections.length === 0 && (options.split || signalRows.length === 0);
    const firstStart = goals.map((g) => g.versions[0]?.effectiveOn).filter((d): d is string => !!d && d > day).sort()[0];
    // A task is drawn again once it is marked: the keyboard stays on it, wherever it moved to.
    const focusedTask = [element, tasksElement].some((part) => part.contains(document.activeElement)) ? (document.activeElement as HTMLElement).dataset.task : undefined;
    fill(
      element,
      activeGoals.length === 0 && firstStart
        ? h("p", { class: "quiet" }, t("check-in.goals-start", { date: longDate(firstStart) }))
        : nothing
          ? h("p", { class: "quiet" }, t("check-in.nothing-today"))
          : null,
      sections,
      options.split ? null : signalRows.length > 0 ? h("section", { class: "area" }, h("h3", {}, t("check-in.signals")), h("ul", { class: "entries" }, signalRows)) : null,
      options.split ? null : offer,
      problem.element,
    );
    if (options.split) {
      // On the dashboard, the open tasks by area, then the ones done today together at the bottom.
      const taskSections = byArea(false, dayTasks.filter((t) => t.version.status !== "done"));
      const doneTasks = dayTasks.filter((t) => t.version.status === "done");
      const completed = doneTasks.length > 0 ? h("section", { class: "area tasks-completed" }, h("h3", {}, t("check-in.tasks-completed")), h("ul", { class: "entries" }, doneTasks.map((t) => taskRow(t.task)))) : null;
      // A gauge is drawn again once its rating is saved: the keyboard stays on it.
      const focused = signalsElement.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.signal : undefined;
      fill(signalsElement, signalRows.length > 0 ? h("ul", { class: "entries" }, signalRows) : offer ?? h("p", { class: "quiet" }, t("check-in.no-signals")));
      if (focused) signalsElement.querySelector<HTMLElement>(`[data-signal="${focused}"]`)?.focus();
      fill(tasksElement, taskSections.length > 0 ? taskSections : h("p", { class: "quiet" }, t("check-in.no-tasks")), completed);
    }
    if (focusedTask) (element.querySelector<HTMLElement>(`[data-task="${focusedTask}"]`) ?? tasksElement.querySelector<HTMLElement>(`[data-task="${focusedTask}"]`))?.focus();
  };

  void refresh();
  return { element, signals: signalsElement, tasks: tasksElement, refresh };
}

/** The Signals suggested at the first check-in, and room for the person's own. */
export const SUGGESTED_SIGNALS = ["Energy", "Mood", "Sleep"] as const;

/**
 * Signals, explained and offered (ADR-0026): picked from a few suggestions
 * or named, then rated each day from here. "Not now" is a fine answer; it
 * isn't asked again, and Signals can be added in Settings.
 */
function signalOffer(client: Client, day: Day, headed: boolean, onDone: () => void): HTMLElement {
  const picked = new Set<string>();
  const problem = note();
  const own = h("input", { type: "text", "aria-label": t("check-in.own-signal-label"), placeholder: t("check-in.own-signal-placeholder") });
  const tiles = SUGGESTED_SIGNALS.map((name) => {
    const tile = h("button", { type: "button", class: "segment choice", "aria-pressed": "false" }, h("span", { class: "choice-text" }, name));
    tile.addEventListener("click", () => {
      if (picked.has(name)) picked.delete(name);
      else picked.add(name);
      tile.setAttribute("aria-pressed", String(picked.has(name)));
    });
    return tile;
  });
  const finish = async (add: boolean) => {
    try {
      const names = add ? [...picked, ...(own.value.trim() ? [own.value.trim()] : [])] : [];
      if (add && names.length === 0) return problem.say(t("check-in.pick-one"));
      for (const name of names) await client.saveSignalVersion({ signalId: null, name, effectiveOn: day });
      await client.setSignalsOffered(true);
      onDone();
    } catch (error) {
      problem.say(String(error));
    }
  };
  return h(
    "section",
    { class: "area signal-offer" },
    headed ? h("h3", {}, t("check-in.signals")) : null,
    h("p", { class: "script" }, t("check-in.signal-explained")),
    h("p", { class: "quiet" }, t("check-in.signal-offer")),
    h("div", { class: "segmented", role: "group", "aria-label": t("check-in.suggested-label") }, tiles),
    own,
    h("div", { class: "actions" }, button(t("check-in.start-rating"), () => void finish(true), { className: "button" }), button(t("check-in.not-now"), () => void finish(false), { className: "button quiet" })),
    problem.element,
  );
}

/** Today's tasks' quarter, for a task added from the dashboard. */
export const taskQuarter = (today: Day, dueOn: Day | null) => quarterKey(dueOn && dueOn > today ? dueOn : today);
