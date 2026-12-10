/**
 * The faith and spirituality question (ADR-0021), as the first onboarding
 * screen and Settings both ask it. "Include faith and God" opens a second
 * question, which traditions to add, listing only the traditions the content
 * has questions for. Tags never reach the screen: only these plain choices.
 */
import type { FaithPreference } from "../data/types.ts";
import { FAITH_CHOICES, FAITH_QUESTION, GENERAL, GENERAL_TEXT, TRADITION_QUESTION, traditionName } from "../logic/faith.ts";
import { h } from "../ui/dom.ts";
import { TRADITIONS } from "./questions.ts";

/** A row of choices, each with a short line on what it means; the picked one pressed. */
function choices<V extends string>(label: string, options: readonly { value: V; text: string; detail?: string }[], current: V | undefined, onPick: (value: V) => void): HTMLElement {
  const group = h("div", { class: "segmented choices", role: "group", "aria-label": label });
  const draw = (picked: V | undefined) =>
    group.replaceChildren(
      ...options.map((o) =>
        h(
          "button",
          { type: "button", class: "segment choice", "aria-pressed": String(o.value === picked), onclick: () => (draw(o.value), onPick(o.value)) },
          h("span", { class: "choice-text" }, o.text),
          o.detail ? h("span", { class: "choice-detail" }, o.detail) : null,
        ),
      ),
    );
  draw(current);
  return group;
}

/**
 * The question, and the tradition question when it applies. `current` is
 * null until it has been answered. Every pick calls `onPick` with the whole
 * preference; picking faith starts with no tradition in particular.
 */
export function faithPicker(current: FaithPreference | null, onPick: (preference: FaithPreference) => void, traditions: readonly string[] = TRADITIONS): HTMLElement {
  let preference = current;
  const follow = h("div", { class: "faith-tradition" });
  const drawFollow = () => {
    follow.replaceChildren();
    if (preference?.faith !== "faith" || traditions.length === 0) return;
    const options = [{ value: GENERAL, text: GENERAL_TEXT }, ...traditions.map((t) => ({ value: t, text: traditionName(t) }))];
    follow.append(
      h("p", {}, TRADITION_QUESTION),
      choices(TRADITION_QUESTION, options, preference.tradition ?? GENERAL, (t) => {
        preference = { faith: "faith", tradition: t === GENERAL ? null : t };
        onPick(preference);
      }),
    );
  };
  drawFollow();
  return h(
    "div",
    { class: "faith" },
    h("p", {}, FAITH_QUESTION),
    choices(FAITH_QUESTION, FAITH_CHOICES, current?.faith, (faith) => {
      if (preference?.faith === faith) return;
      preference = { faith, tradition: null };
      onPick(preference);
      drawFollow();
    }),
    follow,
  );
}
