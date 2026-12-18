/**
 * Adding a Signal between meetings (ADR-0009), with no dialog: the plus by
 * the Signals heading gives way to a small field under it. Enter or the
 * field's own plus keeps the Signal, rated from today; Escape or a click
 * anywhere else lets it go. The dashboard's Signals panel and Settings ▸
 * Signals both use it.
 */
import { Plus } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { copyFrom } from "../logic/copy.ts";
import { button, h, note } from "../ui/dom.ts";

const t = copyFrom("interface/everyday.txt");

export interface SignalAdder {
  /** Goes by the heading: opens the field, and hides while it is open. */
  readonly plus: HTMLButtonElement;
  /** Goes under the heading: holds the field while it is open. */
  readonly slot: HTMLElement;
}

export function signalAdder(client: Client, today: Day, onAdded: () => void): SignalAdder {
  const slot = h("div", { class: "signal-add-slot" });
  const plus = button(t("dashboard.add-signal"), () => open(), { icon: Plus, iconOnly: true, className: "panel-plus" });
  let closing = false;

  const close = (refocus: boolean) => {
    if (closing) return;
    closing = true;
    slot.replaceChildren();
    plus.hidden = false;
    if (refocus) plus.focus();
    closing = false;
  };

  const open = () => {
    const problem = note();
    const name = h("input", { type: "text", "aria-label": t("add-signal.label"), placeholder: t("add-signal.label") });
    const save = button(t("add-signal.save"), () => undefined, { icon: Plus, iconOnly: true, type: "submit", className: "panel-plus signal-add-save" });
    // Pressing it leaves the keyboard in the field, so the field isn't let go before the click.
    save.addEventListener("mousedown", (event) => event.preventDefault());
    const form = h("form", { class: "signal-add" }, name, save, problem.element);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!name.value.trim()) return close(true);
      try {
        await client.saveSignalVersion({ signalId: null, name: name.value.trim(), effectiveOn: today });
        // Adding one answers the first check-in's offer (ADR-0026): it isn't made again.
        await client.setSignalsOffered(true);
        close(false);
        onAdded();
      } catch (error) {
        problem.say(String(error));
      }
    });
    // Escape lets it go, and only it: in Settings it would close the dialog too.
    form.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    });
    // A click anywhere else lets it go.
    form.addEventListener("focusout", (event) => {
      if (!form.contains(event.relatedTarget as Node | null)) queueMicrotask(() => form.isConnected && !form.contains(document.activeElement) && close(false));
    });
    plus.hidden = true;
    slot.replaceChildren(form);
    name.focus();
  };

  return { plus, slot };
}
