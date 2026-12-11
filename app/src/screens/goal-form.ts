/**
 * Adding or changing a goal, task or Signal: its name, category, priority,
 * tracking style and the style's settings. Used by the onboarding's goals
 * step and by Settings, where every change is dated and asks why (ADR-0005).
 */
import type { StyleConfig } from "../../../src/scoring/types.ts";
import type { Category, GoalVersion, Priority } from "../data/types.ts";
import { PRIORITY_WORDS, whatHundredMeans } from "../logic/guided-goals.ts";
import { latest } from "../logic/versions.ts";
import { choiceOf, defaultConfig, STYLE_CHOICES, type StyleChoice } from "../logic/styles.ts";
import { button, h, note } from "../ui/dom.ts";
import { segmented } from "../ui/inputs.ts";

export const PRIORITIES: readonly { value: Priority; text: string }[] = [
  { value: "High", text: "High" },
  { value: "Medium", text: "Medium" },
  { value: "Low", text: "Low" },
];

export interface GoalFormResult {
  readonly choice: StyleChoice;
  readonly name: string;
  readonly categoryId: string;
  readonly priority: Priority;
  /** For goal styles. */
  readonly config?: StyleConfig;
  /** Counts directly in the overall score too (ADR-0006). Goal styles only. */
  readonly elevated?: boolean;
  /** For tasks. */
  readonly dueOn?: string | null;
  /** When the change takes effect, and why (Settings only). */
  readonly effectiveOn?: string;
  readonly reason?: string;
}

const number = (label: string, value: number, min: number, max: number | null, onChange: (n: number) => void) =>
  h("input", {
    type: "number",
    class: "number",
    "aria-label": label,
    value: String(value),
    min: String(min),
    max: max === null ? null : String(max),
    step: "1",
    oninput: (e: Event) => {
      const n = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(n)) onChange(n);
    },
  });

function select<V extends string>(label: string, options: readonly V[], value: V, onChange: (v: V) => void, words: (v: V) => string = (v) => v) {
  return h(
    "select",
    { "aria-label": label, onchange: (e: Event) => onChange((e.target as HTMLSelectElement).value as V) },
    options.map((o) => h("option", { value: o, selected: o === value }, words(o))),
  );
}

const perWords = (per: string) => `a ${per}`;

/** The fields for one style's settings, read back through `current()`. */
function configFields(start: StyleConfig): { element: HTMLElement; current: () => StyleConfig } {
  let config = start;
  const set = (next: StyleConfig) => (config = next);
  let element: HTMLElement;
  switch (start.style) {
    case "frequency":
      element = h(
        "p",
        { class: "config" },
        number("Times", start.times, 1, null, (times) => set({ ...(config as typeof start), times })),
        " times ",
        select("Per", ["day", "week", "month"] as const, start.per, (per) => set({ ...(config as typeof start), per }), perWords),
      );
      break;
    case "negative-frequency":
      element = h(
        "p",
        { class: "config" },
        "At most ",
        number("Limit", start.limit, 0, null, (limit) => set({ ...(config as typeof start), limit })),
        " ",
        select("Per", ["day", "week", "month", "quarter"] as const, start.per, (per) => set({ ...(config as typeof start), per }), perWords),
      );
      break;
    case "qualitative":
      if (start.kind === "concrete") {
        const c = () => config as typeof start;
        element = h(
          "p",
          { class: "config" },
          number("Amount", start.target.amount, 1, null, (amount) => set({ ...c(), target: { ...c().target, amount } })),
          " ",
          h("input", {
            type: "text",
            class: "unit",
            "aria-label": "Unit",
            placeholder: "words",
            value: start.unit ?? "",
            oninput: (e: Event) => set({ ...c(), unit: (e.target as HTMLInputElement).value.trim() }),
          }),
          " ",
          select("Per", ["session", "week", "month", "year"] as const, start.target.per, (per) => set({ ...c(), target: { ...c().target, per } }), perWords),
          ", over ",
          number("Sessions a week", start.sessionsPerWeek, 1, 7, (sessionsPerWeek) => set({ ...c(), sessionsPerWeek })),
          " sessions a week",
        );
      } else {
        element = h(
          "p",
          { class: "config" },
          number("Sessions a week", start.sessionsPerWeek, 1, 7, (sessionsPerWeek) => set({ ...(config as typeof start), sessionsPerWeek })),
          " sessions a week, each rated 1 to 10",
        );
      }
      break;
    case "rating":
      element = h(
        "p",
        { class: "config" },
        "Rated ",
        select("How often", ["daily", "weekly"] as const, start.cadence, (cadence) => set({ ...(config as typeof start), cadence })),
        ", aiming for ",
        number("Target rating", start.target, 1, 10, (target) => set({ ...(config as typeof start), target })),
        " out of 10",
      );
      break;
  }
  return { element, current: () => config };
}

export function goalForm(options: {
  categories: readonly Category[];
  /** The category to start in. */
  categoryId?: string;
  /** The version being changed; none adds a new one. */
  editing?: GoalVersion;
  /** Which choices to offer: Settings leaves tasks to Add task. */
  choices?: readonly StyleChoice[];
  /** Settings asks when the change takes effect and why (ADR-0005). */
  dated?: { today: string };
  /** At a meeting every change, an addition too, needs a reason (ADR-0005). */
  whyRequired?: boolean;
  /** Shows what scoring 100 would take, kept up to date as it is filled in (ADR-0018). */
  showMeaning?: boolean;
  /** Hides the area: the guided goals add to one area at a time. */
  fixedCategory?: boolean;
  /** Asks priority as a plain question ("how much does this one count?") instead of by name (ADR-0026). */
  plainPriority?: string;
  /** Leaves Elevated out: the onboarding doesn't ask it; it is there at meetings and in Settings. */
  noElevated?: boolean;
  submitText: string;
  onSubmit: (result: GoalFormResult) => Promise<void>;
  onCancel?: () => void;
}): HTMLElement {
  const editing = options.editing;
  const offered = STYLE_CHOICES.filter((c) => !options.choices || options.choices.includes(c.key));
  let choice: StyleChoice = editing ? choiceOf(editing.config) : offered[0]!.key;
  let priority: Priority = editing?.priority ?? "Medium";
  const problem = note();

  const name = h("input", { type: "text", class: "wide", "aria-label": "Name", placeholder: "Name it", value: editing?.name ?? "" });
  const category = h(
    "select",
    { "aria-label": "Area" },
    options.categories.map((c) => {
      const v = latest(c);
      return h("option", { value: c.id, selected: c.id === (editing?.categoryId ?? options.categoryId) }, v?.name ?? "");
    }),
  );
  const due = h("input", { type: "date", "aria-label": "Due (optional)" });
  const settings = h("div", { class: "config-slot" });
  let fields: ReturnType<typeof configFields> | undefined;
  const drawSettings = () => {
    if (choice === "task") {
      fields = undefined;
      settings.replaceChildren(h("label", { class: "field" }, "Due (optional) ", due));
    } else if (choice === "signal") {
      fields = undefined;
      settings.replaceChildren();
    } else {
      const start = editing && choiceOf(editing.config) === choice ? editing.config : defaultConfig(choice);
      fields = configFields(start);
      settings.replaceChildren(fields.element);
    }
    categoryRow.hidden = choice === "signal" || !!options.fixedCategory;
    priorityRow.hidden = choice === "signal";
    elevatedRow.hidden = choice === "signal" || choice === "task" || !!options.noElevated;
    drawMeaning();
  };
  const meaning = h("p", { class: "meaning", "aria-live": "polite" });
  const drawMeaning = () => {
    if (!options.showMeaning) return;
    const config = fields?.current();
    meaning.textContent =
      choice === "signal" ? "Signals are rated daily and never scored." : whatHundredMeans(name.value, config ? { config } : { task: { dueOn: due.value || null } });
  };

  const styles = h(
    "select",
    { "aria-label": "How it's tracked", disabled: offered.length === 1 },
    offered.map((c) => h("option", { value: c.key, selected: c.key === choice }, c.label)),
  );
  styles.addEventListener("change", () => {
    choice = styles.value as StyleChoice;
    drawSettings();
  });

  const categoryRow = h("label", { class: "field" }, "Area ", category);
  const priorityRow = options.plainPriority
    ? h("div", { class: "field stacked" }, h("span", {}, options.plainPriority), segmented(options.plainPriority, PRIORITY_WORDS, priority, (p) => (priority = p)))
    : h("div", { class: "field" }, "Priority ", segmented("Priority", PRIORITIES, priority, (p) => (priority = p)));
  const elevated = h("input", { type: "checkbox", "aria-label": "Elevated", checked: editing?.elevated ?? false });
  const elevatedRow = h("label", { class: "field check" }, elevated, " Elevated: also counts on its own in the overall score");
  const effective = h("input", { type: "date", "aria-label": "From", value: options.dated?.today ?? "" });
  const reason = h("input", { type: "text", class: "wide", "aria-label": "Why", placeholder: "Why? (it goes in the next report)" });

  const form = h(
    "form",
    { class: "goal-form" },
    h("label", { class: "field" }, "Name ", name),
    h("label", { class: "field" }, "Tracked as ", styles),
    settings,
    options.showMeaning ? meaning : null,
    categoryRow,
    priorityRow,
    elevatedRow,
    options.dated ? h("label", { class: "field" }, "From ", effective) : null,
    (options.dated && editing) || options.whyRequired ? h("label", { class: "field" }, "Why ", reason) : null,
    h(
      "div",
      { class: "actions" },
      options.onCancel ? button("Cancel", () => options.onCancel!(), { className: "button quiet" }) : null,
      button(options.submitText, () => undefined, { type: "submit" }),
    ),
    problem.element,
  );
  form.addEventListener("input", drawMeaning);
  form.addEventListener("change", drawMeaning);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!name.value.trim()) return problem.say("Give it a name.");
    if (options.dated && !effective.value) return problem.say("Pick the day it starts.");
    if (options.whyRequired && !reason.value.trim()) return problem.say("Say why, so the record shows it.");
    try {
      await options.onSubmit({
        choice,
        name: name.value.trim(),
        categoryId: category.value,
        priority,
        config: fields?.current(),
        elevated: choice === "task" || choice === "signal" || options.noElevated ? undefined : elevated.checked,
        dueOn: choice === "task" ? due.value || null : undefined,
        effectiveOn: options.dated ? effective.value : undefined,
        reason: reason.value.trim() || undefined,
      });
    } catch (error) {
      problem.say(String(error));
    }
  });
  drawSettings();
  queueMicrotask(() => name.focus());
  return form;
}
