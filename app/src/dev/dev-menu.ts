/**
 * DEV-TOOLS (ADR-0022): the Dev button and its menu, shown only in dev mode
 * (`npm run app:dev`). Temporary: the dashboard and Settings each call in
 * here once, on lines marked DEV-TOOLS.
 *
 * The menu resets the current meeting or wipes everything (a backup is made
 * first, by the shell), opens the flow map or the wording editor (ADR-0027),
 * and leaves a scratch run. The
 * shell refuses every one of these outside dev mode, whatever the page shows.
 */
import { Map as MapIcon, PenLine, RotateCcw, Trash2, Wrench } from "lucide";
import type { Client } from "../data/client.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { renderFlowMap } from "./flow-screen.ts";
import { closeOthers, scratchBanner } from "./scratch.ts";
import { renderWordingEditor, reopenWanted } from "./wording-screen.ts";
import type { DevOutcome, DevStatus } from "./types.ts";
import "./dev.css";

/** Where the dev tools draw, set by the dashboard each time it draws. */
interface DevContext {
  readonly root: HTMLElement;
  readonly client: Client;
  /** Draws the dashboard again, from whatever data is open now. */
  readonly restart: () => void;
}

let context: DevContext | null = null;

export const CONFIRM = "This can't be undone, though a backup is saved first.";

async function status(client: Client): Promise<DevStatus | null> {
  try {
    const found = await client.devStatus();
    return found.enabled ? found : null;
  } catch {
    // A shell without the dev tools: nothing to show.
    return null;
  }
}

/** The dashboard's Dev button: empty unless dev mode is on. */
export function devButton(root: HTMLElement, client: Client, restart: () => void): HTMLElement {
  context = { root, client, restart };
  const slot = h("span", { class: "dev-slot" });
  void status(client).then((found) => {
    if (!found) return;
    scratchBanner(found.scratch, client, restart);
    slot.append(button("Dev", () => void openDevMenu(), { icon: Wrench, className: "button quiet" }));
    // Saving in the wording editor makes the dev server load the paper again: open it where it was (ADR-0027).
    const reopen = reopenWanted();
    if (reopen) void renderWordingEditor(root, client, restart, reopen);
  });
  return slot;
}

/** The same button in Settings. */
export function devSettingsSection(client: Client): HTMLElement {
  const slot = h("section", { class: "dev-slot" });
  void status(client).then((found) => {
    if (!found) return;
    slot.className = "settings-section";
    slot.append(h("h3", {}, "Dev"), h("div", { class: "actions" }, button("Dev", () => void openDevMenu(), { icon: Wrench, className: "button quiet" })));
  });
  return slot;
}

async function openDevMenu(): Promise<void> {
  if (!context) return;
  const { client } = context;
  const dialog = openDialog("Dev");
  const draw = async (outcome: DevOutcome | null = null) => {
    const found = await status(client);
    const problem = note();
    const confirm = h("div", { class: "form-slot" });
    if (!found) return fill(dialog.body, h("p", {}, "The dev tools are off."));
    const ask = (action: string, detail: string, run: () => Promise<DevOutcome>) =>
      confirm.replaceChildren(
        h(
          "div",
          { class: "goal-form" },
          h("p", {}, CONFIRM),
          h("p", { class: "quiet" }, detail),
          h(
            "div",
            { class: "actions" },
            button("Cancel", () => confirm.replaceChildren(), { className: "button quiet" }),
            button(action, async () => {
              try {
                const done = await run();
                closeOthers(dialog.body);
                context?.restart();
                await draw(done);
              } catch (error) {
                problem.say(String(error));
              }
            }, { icon: action.startsWith("Wipe") ? Trash2 : RotateCcw }),
          ),
        ),
      );
    const target = found.resetTarget;
    const targetWords = !target
      ? "There is no meeting to reset."
      : target.onboarding
        ? `The first meeting${target.meeting.finishedAt ? "" : ", unfinished,"} and everything it set up. Waystone goes back to a fresh install.`
        : `The ${target.meeting.kind} meeting for ${target.meeting.periodStart} to ${target.meeting.periodEnd}${target.meeting.finishedAt ? "" : ", unfinished,"} and everything written since it started.`;
    const reportWords = "Report files already in your reports folder are left alone.";
    fill(
      dialog.body,
      outcome ? h("p", { class: "dev-outcome", role: "status" }, outcome.said, outcome.backup ? ` A copy was saved first: ${outcome.backup}.` : "") : null,
      found.scratch ? h("p", { class: "quiet" }, "A scratch run is open. Leave it before resetting or wiping.") : null,
      h(
        "ul",
        { class: "plan-list" },
        h(
          "li",
          { class: "plan-item" },
          h("span", {}, "Reset the current meeting", h("span", { class: "entry-detail" }, ` ${targetWords}`)),
          target && !found.scratch
            ? button("Reset", () => ask("Reset the meeting", `${targetWords} ${reportWords}`, () => client.devResetCurrentMeeting()), { icon: RotateCcw, className: "button quiet" })
            : null,
        ),
        h(
          "li",
          { class: "plan-item" },
          h("span", {}, "Wipe everything", h("span", { class: "entry-detail" }, " Back to a fresh install. Backups are kept.")),
          found.scratch ? null : button("Wipe", () => ask("Wipe everything", `Every meeting, goal and check-in goes. ${reportWords}`, () => client.devWipeEverything()), { icon: Trash2, className: "button quiet" }),
        ),
        h(
          "li",
          { class: "plan-item" },
          h("span", {}, "Flow map", h("span", { class: "entry-detail" }, " Every step of every meeting, on one paper.")),
          button("Open", () => {
            closeOthers();
            if (context) void renderFlowMap(context.root, client, context.restart);
          }, { icon: MapIcon, className: "button quiet" }),
        ),
        h(
          "li",
          { class: "plan-item" },
          h("span", {}, "Wording editor", h("span", { class: "entry-detail" }, " Every word Waystone says, to change and save, with the screen beside it.")),
          button("Open", () => {
            closeOthers();
            if (context) void renderWordingEditor(context.root, client, context.restart);
          }, { icon: PenLine, className: "button quiet" }),
        ),
      ),
      confirm,
      problem.element,
    );
  };
  await draw();
}
