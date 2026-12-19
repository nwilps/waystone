/**
 * The goal cards (ADR-0028): six in one column, one short row each. Opening
 * a card shows the goal's name and only that card's blanks, with defaults;
 * one card is open at a time. The onboarding adds its goals with them, and
 * Settings ▸ Goals its new ones, so a goal is added the same way everywhere.
 * Their words are the onboarding's, where they are first seen.
 */
import { Ban, CalendarCheck, ChevronDown, ChevronUp, CircleCheck, Gauge, Hash, Plus, Repeat, X } from "lucide";
import { parseDueDate } from "../logic/birth-date.ts";
import { copyFrom } from "../logic/copy.ts";
import { CADENCES, CARD_PERIODS, GOAL_CARDS, SESSION_PERIODS, cardDefaults, cardGoal, type CardKey, type CardValues, type Scored } from "../logic/guided-goals.ts";
import { dateBoxes } from "../ui/date-boxes.ts";
import { button, fill, h, icon, note } from "../ui/dom.ts";
import { dropdown } from "../ui/dropdown.ts";
import { ledGauge } from "../ui/led-gauge.ts";

const t = copyFrom("interface/onboarding.txt");

/** The six goal cards, by their Lucide icon. */
const CARD_ICONS = { often: Repeat, less: Ban, number: Hash, "show-up": CalendarCheck, rate: Gauge, done: CircleCheck } as const;

/** A whole number as typed, or NaN; the card's own rules correct it quietly (`cardGoal`). */
const typed = (input: HTMLInputElement) => (input.value.trim() === "" ? Number.NaN : Number(input.value));

/**
 * The fill-in sentence for one card (ADR-0028): only its blanks, each
 * starting at its default, read back through `values()`. A blank that can't
 * be read yet (a due date half typed) is said by `problem()`.
 */
function cardBlanks(key: CardKey, start: CardValues, changed: () => void): { element: HTMLElement; values: () => CardValues; problem: () => string | null } {
  let values = start;
  let problem: () => string | null = () => null;
  const set = (next: Partial<CardValues>) => ((values = { ...values, ...next }), changed());
  const number = (label: string, value: number | null, min: number, max: number | null, onSet: (input: HTMLInputElement) => void) => {
    const input = h("input", { type: "number", class: "number", "aria-label": label, value: value === null ? "" : String(value), min: String(min), max: max === null ? null : String(max), step: "1" });
    input.addEventListener("input", () => onSet(input));
    return input;
  };
  const period = (label: string, options: readonly { value: string; text: string }[] | readonly string[], value: string, onSet: (v: string) => void) =>
    dropdown(
      h(
        "select",
        { "aria-label": label, onchange: (e: Event) => onSet((e.target as HTMLSelectElement).value) },
        options.map((o) => (typeof o === "string" ? { value: o, text: o } : o)).map((o) => h("option", { value: o.value, selected: o.value === value }, o.text)),
      ),
    );
  const count = () => number(t("area-goals.count-label"), start.count, key === "less" ? 0 : 1, null, (i) => set({ count: typed(i) }));
  const sentence = (...parts: (Node | string)[]) => h("p", { class: "config" }, ...parts.flatMap((p, i) => (i === 0 ? [p] : [" ", p])));
  const lines: HTMLElement[] = [];
  switch (key) {
    case "often":
      lines.push(sentence(count(), t("area-goals.often-times"), period(t("area-goals.per-label"), CARD_PERIODS.often!, start.per, (per) => set({ per }))));
      break;
    case "less":
      lines.push(sentence(t("area-goals.less-lead"), count(), t("area-goals.less-per"), period(t("area-goals.per-label"), CARD_PERIODS.less!, start.per, (per) => set({ per }))));
      break;
    case "number": {
      // "[500] [words] per [session]", and per session only, "[4] [sessions] a [week]" (ADR-0028, 2026-12-14).
      const unit = h("input", { type: "text", class: "unit", "aria-label": t("area-goals.number-unit-label"), placeholder: t("area-goals.number-unit-placeholder"), value: start.unit });
      unit.addEventListener("input", () => set({ unit: unit.value }));
      const label = h("input", { type: "text", class: "unit", "aria-label": t("area-goals.number-sessions-name-label"), placeholder: t("area-goals.number-sessions-default"), value: start.sessionsLabel });
      label.addEventListener("input", () => set({ sessionsLabel: label.value }));
      const perSession = sentence(
        number(t("area-goals.number-sessions-label"), start.sessions, 1, null, (i) => set({ sessions: typed(i) })),
        label,
        t("area-goals.number-sessions-per"),
        period(t("area-goals.number-sessions-per-label"), SESSION_PERIODS, start.sessionsPer, (sessionsPer) => set({ sessionsPer })),
      );
      perSession.hidden = start.per !== "session";
      lines.push(
        sentence(count(), unit, t("area-goals.number-per"), period(t("area-goals.number-per-label"), CARD_PERIODS.number!, start.per, (per) => ((perSession.hidden = per !== "session"), set({ per })))),
        perSession,
      );
      break;
    }
    case "show-up":
      lines.push(sentence(number(t("area-goals.count-label"), start.count, 1, 7, (i) => set({ count: typed(i) })), t("area-goals.show-up-rest")));
      break;
    case "rate": {
      // Where you are now, on the Signals' gauge; the target is two above, quietly (ADR-0028, 2026-12-14).
      const cadences = CADENCES.map((value) => ({ value, text: { daily: t("area-goals.rate-daily"), weekly: t("area-goals.rate-weekly"), monthly: t("area-goals.rate-monthly") }[value] }));
      const now = ledGauge({ label: t("area-goals.rate-start-label"), value: start.start, onChange: (rating) => set({ start: rating }), onClear: () => set({ start: null }) });
      lines.push(
        sentence(period(t("area-goals.rate-cadence-label"), cadences, start.cadence, (cadence) => set({ cadence: cadence as CardValues["cadence"] }))),
        h("div", { class: "config" }, h("span", {}, t("area-goals.rate-start-label")), now.element),
      );
      break;
    }
    case "done": {
      const fallback = h("p", { class: "quiet" }, t("area-goals.done-default"));
      const due = dateBoxes(t("area-goals.done-label"), start.dueOn, () => {
        fallback.hidden = !due.empty();
        const parsed = parseDueDate(...due.parts());
        if ("day" in parsed) set({ dueOn: parsed.day });
      });
      fallback.hidden = !due.empty();
      problem = () => {
        const parsed = parseDueDate(...due.parts());
        return "problem" in parsed ? parsed.problem : null;
      };
      lines.push(sentence(t("area-goals.done-by"), due.element), fallback);
      break;
    }
  }
  return { element: h("div", { class: "fill-in" }, ...lines), values: () => values, problem: () => problem() };
}

export interface GoalComposerOptions {
  /** A goal or one-off being changed: its name, and the card and blanks it was made with. */
  readonly start?: { readonly name: string; readonly key: CardKey; readonly values: CardValues } | null;
  /** Shown above the cards: Settings' area. */
  readonly lead?: HTMLElement | null;
  /**
   * Closing the open card: with this, the composer is put away; without it,
   * the cards stay, all closed.
   */
  readonly putAway?: (() => void) | null;
  /**
   * Settings' foot, under the cards: a small cross that lets it go, and
   * these words on the button that keeps it. Without it, the plus beside the
   * name keeps it, as in the onboarding.
   */
  readonly foot?: { readonly save: string; readonly cancel: string; readonly onCancel: () => void } | null;
  readonly onSave: (name: string, made: Scored) => Promise<void>;
}

/** The six cards in their form; `name` is the open card's name field, read to see whether anything was typed. */
export function goalComposer(options: GoalComposerOptions): { form: HTMLFormElement; name: HTMLInputElement } {
  let key: CardKey | null = null;
  let blanks: ReturnType<typeof cardBlanks> | null = null;
  const problem = note();
  // One name field, carried into whichever card is open, so switching cards keeps what was typed.
  const goalName = h("input", { type: "text", class: "wide", "aria-label": t("area-goals.name-label"), placeholder: t("area-goals.name-placeholder"), value: options.start?.name ?? "" });
  const foot = options.foot;
  const save = foot ? button(foot.save, () => undefined, { type: "submit" }) : null;
  const cards = h("div", { class: "kind-cards", role: "group", "aria-label": t("area-goals.cards-label") });
  const drawCards = () => {
    if (save) save.disabled = key === null;
    fill(
      cards,
      GOAL_CARDS.map((c) => {
        const isOpen = c.key === key;
        const row = h(
          "button",
          { type: "button", class: "kind-card", "aria-expanded": String(isOpen), onclick: () => (isOpen ? close() : pick(c.key)) },
          icon(CARD_ICONS[c.key]),
          h("span", { class: "kind-card-words" }, h("span", { class: "choice-text" }, c.name), h("span", { class: "kind-card-example" }, c.example)),
          icon(isOpen ? ChevronUp : ChevronDown),
        );
        if (!isOpen || !blanks) return row;
        // The plus right beside the name it keeps (fourth round), unless a foot keeps it.
        const section = h(
          "div",
          { class: "kind-card-section" },
          h("div", { class: "goal-name-row" }, goalName, foot ? null : button(t("area-goals.save"), () => undefined, { icon: Plus, iconOnly: true, type: "submit", className: "icon-button" })),
          blanks.element,
          problem.element,
        );
        return h("div", { class: "kind-card-open" }, row, section);
      }),
    );
  };
  const pick = (picked: CardKey, start: CardValues = cardDefaults(picked)) => {
    key = picked;
    blanks = cardBlanks(picked, start, () => problem.say(null));
    problem.say(null);
    drawCards();
    queueMicrotask(() => goalName.focus());
  };
  const close = () => {
    if (options.putAway) return options.putAway();
    key = null;
    blanks = null;
    problem.say(null);
    drawCards();
  };
  const form = h(
    "form",
    { class: "goal-composer" },
    options.lead ?? null,
    cards,
    foot && save
      ? h("div", { class: "actions form-actions" }, button(foot.cancel, foot.onCancel, { icon: X, iconOnly: true, className: "icon-button form-cancel" }), save)
      : null,
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!key || !blanks) return;
    const words = goalName.value.trim();
    if (!words) return problem.say(t("area-goals.write-it"));
    const issue = blanks.problem();
    if (issue) return problem.say(issue);
    try {
      await options.onSave(words, cardGoal(key, blanks.values()));
    } catch (error) {
      problem.say(error instanceof Error ? error.message : String(error));
    }
  });
  if (options.start) pick(options.start.key, options.start.values);
  else drawCards();
  return { form, name: goalName };
}
