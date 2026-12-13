/**
 * The frame every meeting runs in, the onboarding included: one step on the
 * screen at a time, Back and Continue, and every step reached recorded, so an
 * unfinished meeting reopens at the exact step it was left on (ADR-0014).
 *
 * Each step is one large card in the middle of the window, with Back and
 * Continue beside it, outside the card, so they stay where they are however
 * far the card scrolls. The left and right arrow keys do the same as Back and
 * Continue when nothing is being typed (logic/keys.ts). A new step slides in
 * softly from the side it was travelled to (ui/motion.ts).
 */
import { ArrowLeft, ArrowRight } from "lucide";
import type { Client } from "../data/client.ts";
import type { StepReached } from "../data/types.ts";
import { copyFrom } from "../logic/copy.ts";
import { arrowMove, type KeyTarget } from "../logic/keys.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { slideIn, type Travel } from "../ui/motion.ts";
import { linked } from "../ui/term.ts";

const t = copyFrom("interface/shared.txt");

/** What a step gives the page: its content, and what happens on leaving it. */
export interface Page {
  readonly heading?: string;
  readonly lines?: readonly string[];
  readonly body: (Node | null)[];
  readonly nextText?: string;
  /** Saves anything still pending. Runs on Back and on Continue. */
  readonly save?: () => Promise<void>;
  /** A sentence saying what's missing, or null to go on. Runs on Continue only. */
  readonly ready?: () => Promise<string | null>;
  /** Replaces moving to the next step (the last step's button). */
  readonly finish?: () => Promise<void>;
  /** Runs once the page is on screen (the reveal plays from here). */
  readonly shown?: () => void;
  /** Where Continue goes instead of the next step (back to a review that sent the user here). */
  readonly nextStep?: string;
  /** Moves forward inside the page (the next area); true if it did, so the step stays. */
  readonly advance?: () => Promise<boolean>;
  /** Moves back inside the page; true if it did. */
  readonly retreat?: () => Promise<boolean>;
  /** A quiet way past the step without answering it ("Skip this one"): runs, then moves on. */
  readonly skip?: { readonly text: string; readonly run?: () => Promise<void> };
  /** Something quiet beside the footer's buttons (a line, or a second way on). */
  readonly aside?: Node | null;
  /** Continue as a quiet button, of equal weight with what sits beside it. */
  readonly quietNext?: boolean;
}

export interface Stepper {
  readonly screen: HTMLElement;
  readonly client: Client;
  readonly meetingId: string;
  /** Read each time a step is drawn: the onboarding's day-one prompts follow the first screen's answer. */
  readonly steps: readonly string[];
  /** Every step reached so far; the stepper adds to it. */
  readonly reached: StepReached[];
  /**
   * The page for a step. `arrived` is true when it was just reached by moving
   * to it. `goTo` leaves the page for any step, saving it first (an Edit link).
   */
  readonly pageFor: (step: string, arrived: boolean, goTo: (step: string) => Promise<void>) => Promise<Page>;
  /** A small line above the heading ("Day one: looking back"). */
  readonly label?: (step: string) => string | null;
  /** Extra controls in the corner (Leave for now). */
  readonly corner?: () => Node | null;
  /** The Waystone words that may be underlined on a step (ADR-0026): those already taught. */
  readonly words?: (step: string) => readonly string[];
}

/**
 * DEV-TOOLS (ADR-0029): the step on screen, and how to draw it again after
 * saving it, so Edit words can be turned on and off inside a meeting without
 * leaving it. Never set in a build for real use.
 */
export const devStep: { current: { article: HTMLElement; redraw: () => Promise<void> } | null } = { current: null };

export async function runSteps(stepper: Stepper, start: string): Promise<void> {
  const { screen, client, meetingId } = stepper;
  /** Which way the last move went: the next step slides in from that side. */
  let travel: Travel = "forward";
  /** What the arrow keys do on the step on screen. */
  let keys: { article: HTMLElement; back: (() => void) | null; next: () => void } | null = null;
  let moving = false;

  const onKey = (event: KeyboardEvent) => {
    if (!screen.isConnected) return window.removeEventListener("keydown", onKey);
    // Only while the step's card is on screen: not on what a finished meeting shows next.
    if (!keys?.article.isConnected || moving || document.querySelector("dialog[open]")) return;
    const move = arrowMove(event, keyTarget(event.target));
    const run = move === "back" ? keys.back : move === "next" ? keys.next : null;
    if (!run) return;
    event.preventDefault();
    run();
  };
  window.addEventListener("keydown", onKey);

  const go = async (step: string) => {
    stepper.reached.push(await client.reachStep(meetingId, step));
    await draw(step, true);
  };

  const draw = async (step: string, arrived: boolean) => {
    let page: Page;
    const goTo = (target: string) => leave(target, false, true);
    page = await stepper.pageFor(step, arrived, goTo);
    const problem = note();
    const steps = stepper.steps;
    const index = steps.indexOf(step);
    const back = index > 0 ? steps[index - 1]! : null;
    const next = page.nextStep ?? (index >= 0 && index + 1 < steps.length ? steps[index + 1]! : null);
    async function leave(target: string | null, check: boolean, jump = false, skipping = false): Promise<void> {
      travel = check || skipping || jump ? "forward" : "back";
      moving = true;
      try {
        if (skipping) await page.skip?.run?.();
        await page.save?.();
        if (skipping) {
          if (await page.advance?.()) return problem.say(null);
          if (target === null) return void (await page.finish?.());
          return await go(target);
        }
        if (!jump && !check && (await page.retreat?.())) return problem.say(null);
        if (check) {
          const missing = (await page.ready?.()) ?? null;
          if (missing) return problem.say(missing);
          if (!page.nextStep && (await page.advance?.())) return problem.say(null);
        }
        if (target === null || (check && page.finish)) {
          await page.finish?.();
          return;
        }
        await go(target);
      } catch (error) {
        problem.say(String(error));
      } finally {
        moving = false;
      }
    }
    const label = stepper.label?.(step) ?? null;
    const words = stepper.words?.(step) ?? [];
    const goBack = back ? () => void leave(back, false) : null;
    const goOn = () => void leave(next, true);
    const article = h(
      "article",
      { class: `step step-${step.replace(/:.*/, "")} panel` },
      stepper.corner?.() ?? null,
      label ? h("p", { class: "step-day" }, label) : null,
      page.heading ? h("h1", {}, page.heading) : null,
      (page.lines ?? []).map((line) => h("p", { class: "script" }, linked(line, words))),
      page.body,
      problem.element,
    );
    // Back and Continue sit outside the card, so they never scroll away with it.
    const frame = h(
      "div",
      { class: "slide-frame" },
      h("div", { class: "slide-side slide-side-back" }, goBack ? button(t("stepper.back"), goBack, { icon: ArrowLeft, className: "button quiet" }) : null),
      article,
      h(
        "div",
        { class: "slide-side step-onward" },
        button(page.nextText ?? (page.nextStep ? t("stepper.back-to-review") : t("stepper.continue")), goOn, { icon: ArrowRight, className: page.quietNext ? "button quiet" : "button" }),
        page.skip ? button(page.skip.text, () => void leave(next, false, false, true), { className: "button quiet" }) : null,
        page.aside ?? null,
      ),
    );
    fill(screen, frame);
    keys = { article, back: goBack, next: goOn };
    if (arrived) slideIn(article, travel);
    // DEV-TOOLS (ADR-0029): temporary.
    if (import.meta.env.DEV) devStep.current = { article, redraw: async () => (await page.save?.(), await draw(step, false)) };
    screen.querySelector<HTMLElement>("[autofocus], textarea, input")?.focus();
    page.shown?.();
  };

  if (stepper.reached.length === 0) await go(start);
  else await draw(start, false);
}

/** What an arrow key pressed on `target` is for: typing, a control that moves by arrows, or nothing. */
function keyTarget(target: EventTarget | null): KeyTarget {
  if (!(target instanceof HTMLElement)) return "other";
  if (target.isContentEditable || target.closest("textarea, select, [contenteditable]")) return "field";
  if (target instanceof HTMLInputElement) return ["checkbox", "radio", "button", "submit", "reset"].includes(target.type) ? "other" : "field";
  if (target.closest("[role=slider], [role=radiogroup], [role=listbox], [role=menu], [role=grid]")) return "arrows";
  return "other";
}
