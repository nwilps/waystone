/**
 * Small inputs shared by the onboarding and the dashboard.
 */
import { Lock, Minus, Plus } from "lucide";
import { feltScoreFrom } from "../logic/check-in.ts";
import { button, h, icon, note } from "./dom.ts";

/** A row of choices, one pressed. */
export function segmented<V extends string | number>(
  label: string,
  options: readonly { value: V; text: string }[],
  current: V | undefined,
  onPick: (value: V) => void,
): HTMLElement {
  const group = h("div", { class: "segmented", role: "group", "aria-label": label });
  const draw = (selected: V | undefined) => {
    group.replaceChildren(
      ...options.map((o) =>
        h(
          "button",
          {
            type: "button",
            class: "segment",
            "aria-pressed": String(o.value === selected),
            onclick: () => {
              draw(o.value);
              onPick(o.value);
            },
          },
          o.text,
        ),
      ),
    );
  };
  draw(current);
  return group;
}

const TEN = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, text: String(i + 1) }));

/** 1 to 10, one tap. */
export function ratingPicker(label: string, current: number | undefined, onPick: (rating: number) => void): HTMLElement {
  return segmented(label, TEN, current, onPick);
}

/** − n +, starting blank when nothing is logged. */
export function counter(label: string, current: number | undefined, onStep: (by: number) => void): HTMLElement {
  const shown = h("output", { class: "counter-value", "aria-label": label }, current === undefined ? "–" : String(current));
  return h(
    "div",
    { class: "counter" },
    button(`One less ${label}`, () => onStep(-1), { icon: Minus, iconOnly: true, className: "icon-button" }),
    shown,
    button(`One more ${label}`, () => onStep(1), { icon: Plus, iconOnly: true, className: "icon-button" }),
  );
}

/**
 * A felt score, 0 to 100, with an optional line on why (ADR-0010, ADR-0012).
 * Once locked in it shows as text with a lock, and can't be changed.
 */
export function feltScore(options: {
  label: string;
  withWhy: boolean;
  locked: { score: number; note: string | null } | undefined;
  onLock: (score: number, why: string) => Promise<void>;
}): HTMLElement {
  const box = h("div", { class: "felt" });
  const showLocked = (score: number, why: string | null) =>
    box.replaceChildren(
      h("span", { class: "felt-locked" }, icon(Lock), h("strong", {}, String(score)), why ? h("span", { class: "felt-why" }, why) : null),
    );
  if (options.locked) {
    showLocked(options.locked.score, options.locked.note);
    return box;
  }
  const problem = note();
  const score = h("input", {
    type: "text",
    inputMode: "numeric",
    class: "felt-score",
    "aria-label": `${options.label}, 0 to 100`,
    placeholder: "0–100",
    maxLength: 3,
  });
  const why = options.withWhy ? h("input", { type: "text", class: "felt-why-input", "aria-label": "Why, in one line", placeholder: "Why? (optional)" }) : null;
  const lock = button("Lock it in", async () => {
    const value = feltScoreFrom(score.value);
    if (value === undefined) return problem.say("A number from 0 to 100.");
    lock.disabled = true;
    try {
      await options.onLock(value, why?.value.trim() ?? "");
      showLocked(value, why?.value.trim() || null);
    } catch (error) {
      lock.disabled = false;
      problem.say(String(error));
    }
  }, { icon: Lock });
  const refresh = () => {
    const value = feltScoreFrom(score.value);
    lock.querySelector("span")!.textContent = value === undefined ? "Lock it in" : `Lock in ${value}`;
    problem.say(null);
  };
  score.addEventListener("input", refresh);
  score.addEventListener("keydown", (e) => e.key === "Enter" && lock.click());
  why?.addEventListener("keydown", (e) => e.key === "Enter" && lock.click());
  box.append(score, why ?? "", lock, problem.element);
  return box;
}
