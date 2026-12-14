/**
 * Adding or changing a goal, task or Signal: its name, category, priority,
 * tracking style and the style's settings. Used by Settings, the meetings'
 * plan editor and Add task; in Settings every change is dated and asks why
 * (ADR-0005). The onboarding has its own goal cards (ADR-0028).
 */
import type { StyleConfig } from "../../../src/scoring/types.ts";
import type { Category, GoalVersion, Priority } from "../data/types.ts";
import { copyFrom } from "../logic/copy.ts";
import { whatHundredMeans } from "../logic/guided-goals.ts";
import { latest } from "../logic/versions.ts";
import { choiceOf, defaultConfig, STYLE_CHOICES, type StyleChoice } from "../logic/styles.ts";
import { button, h, note } from "../ui/dom.ts";
import { dropdown } from "../ui/dropdown.ts";
import { segmented } from "../ui/inputs.ts";

const t = copyFrom("interface/shared.txt");

export const PRIORITIES: readonly { value: Priority; text: string }[] = [
  { value: "High", get text() { return t("goal-form.priority-high"); } },
  { value: "Medium", get text() { return t("goal-form.priority-medium"); } },
  { value: "Low", get text() { return t("goal-form.priority-low"); } },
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
  return dropdown(
    h(
      "select",
      { "aria-label": label, onchange: (e: Event) => onChange((e.target as HTMLSelectElement).value as V) },
      options.map((o) => h("option", { value: o, selected: o === value }, words(o))),
    ),
  );
}

const perWords = (per: string) => t("goal-form.per", { per });

type Concrete = Extract<StyleConfig, { kind: "concrete" }>;

/**
 * This form sets a concrete goal as sessions a week. A goal set in the
 * onboarding with sessions per another period, or as a total (ADR-0028),
 * keeps its shape while only its amount or unit changes, and becomes
 * sessions a week once its period or sessions are changed here.
 */
const WEEKLY_PERIODS = ["session", "week", "month", "year"] as const;
const isWeeklyPeriod = (per: string): per is (typeof WEEKLY_PERIODS)[number] => (WEEKLY_PERIODS as readonly string[]).includes(per);
const sessionsAWeek = (c: Concrete) => c.sessionsPerWeek ?? Math.min(7, c.sessions?.per === "week" ? c.sessions.count : 3);
const weekly = (c: Concrete, per: Concrete["target"]["per"] = c.target.per): Concrete => {
  const { sessions: _, ...rest } = c;
  return { ...rest, target: { ...c.target, per: isWeeklyPeriod(per) ? per : "session" }, sessionsPerWeek: sessionsAWeek(c) };
};
const targetPeriods = (per: Concrete["target"]["per"]): readonly Concrete["target"]["per"][] => (isWeeklyPeriod(per) ? WEEKLY_PERIODS : [...WEEKLY_PERIODS, per]);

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
        number(t("goal-form.times-label"), start.times, 1, null, (times) => set({ ...(config as typeof start), times })),
        ` ${t("goal-form.times")} `,
        select(t("goal-form.per-label"), ["day", "week", "month", "quarter"] as const, start.per, (per) => set({ ...(config as typeof start), per }), perWords),
      );
      break;
    case "negative-frequency":
      element = h(
        "p",
        { class: "config" },
        `${t("goal-form.at-most")} `,
        number(t("goal-form.limit-label"), start.limit, 0, null, (limit) => set({ ...(config as typeof start), limit })),
        " ",
        select(t("goal-form.per-label"), ["day", "week", "month", "quarter"] as const, start.per, (per) => set({ ...(config as typeof start), per }), perWords),
      );
      break;
    case "qualitative":
      if (start.kind === "concrete") {
        const c = () => config as typeof start;
        element = h(
          "p",
          { class: "config" },
          number(t("goal-form.amount-label"), start.target.amount, 1, null, (amount) => set({ ...c(), target: { ...c().target, amount } })),
          " ",
          h("input", {
            type: "text",
            class: "unit",
            "aria-label": t("goal-form.unit-label"),
            placeholder: t("goal-form.unit-placeholder"),
            value: start.unit ?? "",
            oninput: (e: Event) => set({ ...c(), unit: (e.target as HTMLInputElement).value.trim() }),
          }),
          " ",
          select(t("goal-form.per-label"), targetPeriods(start.target.per), start.target.per, (per) => set(per === c().target.per ? c() : weekly(c(), per)), perWords),
          `${t("goal-form.over")} `,
          number(t("goal-form.sessions-label"), sessionsAWeek(start), 1, 7, (sessionsPerWeek) => set({ ...weekly(c()), sessionsPerWeek })),
          ` ${t("goal-form.sessions")}`,
        );
      } else {
        element = h(
          "p",
          { class: "config" },
          number(t("goal-form.sessions-label"), start.sessionsPerWeek, 1, 7, (sessionsPerWeek) => set({ ...(config as typeof start), sessionsPerWeek })),
          ` ${t("goal-form.sessions-rated")}`,
        );
      }
      break;
    case "rating":
      element = h(
        "p",
        { class: "config" },
        `${t("goal-form.rated")} `,
        select(t("goal-form.cadence-label"), ["daily", "weekly", "monthly"] as const, start.cadence, (cadence) => set({ ...(config as typeof start), cadence })),
        `${t("goal-form.aiming")} `,
        number(t("goal-form.target-label"), start.target, 1, 10, (target) => set({ ...(config as typeof start), target })),
        ` ${t("goal-form.out-of")}`,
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

  const name = h("input", { type: "text", class: "wide", "aria-label": t("goal-form.name"), placeholder: t("goal-form.name-placeholder"), value: editing?.name ?? "" });
  const category = h(
    "select",
    { "aria-label": t("goal-form.area") },
    options.categories.map((c) => {
      const v = latest(c);
      return h("option", { value: c.id, selected: c.id === (editing?.categoryId ?? options.categoryId) }, v?.name ?? "");
    }),
  );
  const due = h("input", { type: "date", "aria-label": t("goal-form.due") });
  const settings = h("div", { class: "config-slot" });
  let fields: ReturnType<typeof configFields> | undefined;
  const drawSettings = () => {
    if (choice === "task") {
      fields = undefined;
      settings.replaceChildren(h("label", { class: "field" }, `${t("goal-form.due")} `, due));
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
      choice === "signal" ? t("goal-form.signal-meaning") : whatHundredMeans(name.value, config ? { config } : { task: { dueOn: due.value || null } });
  };

  const styles = h(
    "select",
    { "aria-label": t("goal-form.tracked-label"), disabled: offered.length === 1 },
    offered.map((c) => h("option", { value: c.key, selected: c.key === choice }, c.label)),
  );
  styles.addEventListener("change", () => {
    choice = styles.value as StyleChoice;
    drawSettings();
  });

  const categoryRow = h("label", { class: "field" }, `${t("goal-form.area")} `, dropdown(category));
  const priorityRow = h("div", { class: "field" }, `${t("goal-form.priority")} `, segmented(t("goal-form.priority"), PRIORITIES, priority, (p) => (priority = p)));
  const elevated = h("input", { type: "checkbox", "aria-label": t("goal-form.elevated"), checked: editing?.elevated ?? false });
  const elevatedRow = h("label", { class: "field check" }, elevated, ` ${t("goal-form.elevated-detail")}`);
  const effective = h("input", { type: "date", "aria-label": t("goal-form.from"), value: options.dated?.today ?? "" });
  const reason = h("input", { type: "text", class: "wide", "aria-label": t("goal-form.why"), placeholder: t("goal-form.why-placeholder") });

  const form = h(
    "form",
    { class: "goal-form" },
    h("label", { class: "field" }, `${t("goal-form.name")} `, name),
    h("label", { class: "field" }, `${t("goal-form.tracked-as")} `, dropdown(styles)),
    settings,
    options.showMeaning ? meaning : null,
    categoryRow,
    priorityRow,
    elevatedRow,
    options.dated ? h("label", { class: "field" }, `${t("goal-form.from")} `, effective) : null,
    (options.dated && editing) || options.whyRequired ? h("label", { class: "field" }, `${t("goal-form.why")} `, reason) : null,
    h(
      "div",
      { class: "actions" },
      options.onCancel ? button(t("goal-form.cancel"), () => options.onCancel!(), { className: "button quiet" }) : null,
      button(options.submitText, () => undefined, { type: "submit" }),
    ),
    problem.element,
  );
  form.addEventListener("input", drawMeaning);
  form.addEventListener("change", drawMeaning);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!name.value.trim()) return problem.say(t("goal-form.no-name"));
    if (options.dated && !effective.value) return problem.say(t("goal-form.no-start"));
    if (options.whyRequired && !reason.value.trim()) return problem.say(t("goal-form.no-why"));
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
