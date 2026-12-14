/**
 * DEV-TOOLS (ADR-0022): the Dev button and its menu, shown only in dev mode
 * (`npm run app:dev`). Temporary: the dashboard and Settings each call in
 * here once, on lines marked DEV-TOOLS.
 *
 * The menu resets the current meeting or wipes everything (a backup is made
 * first, by the shell), opens the flow map or the wording editor (ADR-0027),
 * turns Edit words on and off (ADR-0029, also by its shortcut, from anywhere),
 * and leaves a scratch run. Settings' Dev section also holds Preview a date
 * (ADR-0031, `preview.ts`) and the window's size (ADR-0015, `window-size.ts`). The
 * shell refuses every one of these outside dev mode, whatever the page shows.
 *
 * Two locks keep it from real use. In a build for real use
 * `import.meta.env.DEV` is false, so the Dev button is never drawn and the
 * wording tools (`wording-screen.ts`, `edit-words.ts`), loaded only behind
 * it, are left out of the build altogether (`test/app/dev/release.test.ts`
 * builds it and looks). In the dev server the button still waits for the
 * shell to say dev mode is on.
 */
import { Map as MapIcon, PenLine, RotateCcw, TextCursorInput, Trash2, Wrench } from "lucide";
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import { devStep } from "../screens/stepper.ts";
import { openDialog } from "../ui/dialog.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { renderFlowMap } from "./flow-screen.ts";
import { previewControl } from "./preview.ts";
import { closeOthers, scratchBanner } from "./scratch.ts";
import type { DevOutcome, DevStatus } from "./types.ts";
import { windowReadout } from "./window-size.ts";
import "./dev.css";

/** Where the dev tools draw, set by the dashboard each time it draws. */
interface DevContext {
  readonly root: HTMLElement;
  readonly client: Client;
  /** Draws the dashboard again, from whatever data is open now. */
  readonly restart: () => void;
}

let context: DevContext | null = null;
/** Draws the Dev menu again while it is open. */
let redrawMenu: (() => void) | null = null;

export const CONFIRM = "This can't be undone, though a backup is saved first.";

/** The wording tools, loaded only in a dev build: a build for real use has no way to them. */
const wordingEditor = () => (import.meta.env.DEV ? import("./wording-screen.ts") : Promise.reject(new Error("The dev tools are off.")));
const editWords = () => (import.meta.env.DEV ? import("./edit-words.ts") : Promise.reject(new Error("The dev tools are off.")));

/** Draws again whatever is on screen, for Edit words' shortcut: a meeting's step where it stands, else the dashboard; and the Dev menu, if open. */
function redrawHere(): void {
  const step = devStep.current;
  if (step?.article.isConnected) void step.redraw().catch(() => context?.restart());
  else context?.restart();
  redrawMenu?.();
}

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
  if (!import.meta.env.DEV) return slot;
  void status(client).then(async (found) => {
    if (!found) return;
    scratchBanner(found.scratch, client, restart);
    slot.append(button("Dev", () => void openDevMenu(), { icon: Wrench, className: "button quiet" }));
    const words = await editWords();
    words.listenForShortcut(client, redrawHere);
    // After the paper is loaded again: the wording editor where it was (ADR-0027), Edit words still on (ADR-0029).
    const wording = await wordingEditor();
    const reopen = wording.reopenWanted();
    if (reopen) return void wording.renderWordingEditor(root, client, restart, reopen);
    if (words.wantedOn() && !words.editWordsOn()) words.turnOn(client, () => context?.restart());
  });
  return slot;
}

/** The same button in Settings, Preview a date (ADR-0031) and the window's size. `close` closes Settings. */
export function devSettingsSection(client: Client, today: Day, close: () => void): HTMLElement {
  const slot = h("section", { class: "dev-slot" });
  if (!import.meta.env.DEV) return slot;
  void status(client).then((found) => {
    if (!found) return;
    slot.className = "settings-section";
    slot.append(h("h3", {}, "Dev"), h("div", { class: "actions" }, button("Dev", () => void openDevMenu(), { icon: Wrench, className: "button quiet" })), previewControl(today, close), windowReadout());
  });
  return slot;
}

async function openDevMenu(): Promise<void> {
  if (!context) return;
  const { client } = context;
  const dialog = openDialog("Dev", () => (redrawMenu = null));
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
    const words = await editWords();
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
            if (words.editWordsOn()) words.turnOff();
            if (context) void wordingEditor().then((w) => context && w.renderWordingEditor(context.root, client, context.restart));
          }, { icon: PenLine, className: "button quiet" }),
        ),
        h(
          "li",
          { class: "plan-item" },
          h("span", {}, "Edit words", h("span", { class: "entry-detail" }, words.editWordsOn() ? " On. Click any words in the app to change them where they stand." : " Use the app as usual, and click any words to change them where they stand.", ` ${words.SHORTCUT} turns it on and off from anywhere, inside a meeting too.`)),
          button(words.editWordsOn() ? "Turn off" : "Turn on", () => {
            closeOthers();
            if (words.editWordsOn()) words.turnOff();
            else words.turnOn(client, () => context?.restart());
          }, { icon: TextCursorInput, className: "button quiet", label: `${words.editWordsOn() ? "Turn off Edit words" : "Turn on Edit words"} (${words.SHORTCUT})` }),
        ),
      ),
      confirm,
      problem.element,
    );
  };
  redrawMenu = () => void draw();
  await draw();
}
