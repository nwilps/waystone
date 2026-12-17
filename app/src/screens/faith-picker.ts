/**
 * The faith and spirituality question (ADR-0021), as the first onboarding
 * screen asks it: its three choices side by side in one row. Settings asks
 * the same in two plain rows (settings.ts). "Include faith and God" opens a second question underneath, which
 * traditions to add, listing only the traditions the content has questions
 * for. It grows in smoothly, its top staying put, and folds away the same
 * way (Noah, fourth round). Tags never reach the screen: only these plain
 * choices.
 */
import type { FaithPreference } from "../data/types.ts";
import { FAITH_CHOICES, faithQuestion, GENERAL, generalText, traditionName, traditionQuestion } from "../logic/faith.ts";
import { h } from "../ui/dom.ts";
import { choices } from "../ui/inputs.ts";
import { unfold } from "../ui/motion.ts";
import { TRADITIONS } from "./questions.ts";

/**
 * The question, and the tradition question when it applies. `current` is
 * null until it has been answered. Every pick calls `onPick` with the whole
 * preference; picking faith starts with no tradition in particular.
 */
export function faithPicker(current: FaithPreference | null, onPick: (preference: FaithPreference) => void, traditions: readonly string[] = TRADITIONS): HTMLElement {
  let preference = current;
  const follow = h("div", { class: "faith-tradition" });
  // What grows: holding the question, so its space above grows with it and nothing jumps.
  const unfolding = h("div", { class: "faith-unfold" }, follow);
  const wanted = () => preference?.faith === "faith" && traditions.length > 0;
  const fillFollow = () => {
    const options = [{ value: GENERAL, text: generalText() }, ...traditions.map((t) => ({ value: t, text: traditionName(t) }))];
    const question = traditionQuestion();
    follow.replaceChildren(
      h("p", {}, question),
      choices(question, options, preference?.faith === "faith" ? preference.tradition ?? GENERAL : GENERAL, (t) => {
        preference = { faith: "faith", tradition: t === GENERAL ? null : t };
        onPick(preference);
      }),
    );
  };
  if (wanted()) fillFollow();
  else unfolding.hidden = true;
  const question = faithQuestion();
  return h(
    "div",
    { class: "faith" },
    h("p", {}, question),
    h(
      "div",
      { class: "faith-row" },
      choices(question, FAITH_CHOICES, current?.faith, (faith) => {
        if (preference?.faith === faith) return;
        const was = wanted();
        preference = { faith, tradition: null };
        onPick(preference);
        if (wanted() && !was) {
          fillFollow();
          unfold(unfolding, true);
        } else if (!wanted() && was) unfold(unfolding, false);
      }),
    ),
    unfolding,
  );
}
