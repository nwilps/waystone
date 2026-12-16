/**
 * The frame every meeting runs in, the onboarding included: one step on the
 * screen at a time, Back and Continue, and every step reached recorded, so an
 * unfinished meeting reopens at the exact step it was left on (ADR-0014).
 * Closing the window saves the step on screen first, as leaving it would
 * (`logic/saving.ts`), so it reopens with everything typed on it.
 *
 * Each step is one large card in the middle of the window, with Back and
 * Continue beside it, outside the card, so they stay where they are however
 * far the card scrolls. The left and right arrow keys do the same as Back and
 * Continue when nothing is being typed, and Enter in a one-line field goes
 * on to the next empty field, or Continues (logic/keys.ts). Back and
 * Continue are arrows only, and Leave for now an icon in the screen's top
 * left corner, outside the card. A new step slides in softly from the side
 * it was travelled to (ui/motion.ts).
 */
import { ArrowLeft, ArrowRight, SquareArrowLeftExit } from "lucide";
import type { Client } from "../data/client.ts";
import type { StepReached } from "../data/types.ts";
import { copyFrom } from "../logic/copy.ts";
import { arrowMove, enterMove, plainEnter, type KeyTarget } from "../logic/keys.ts";
import { keepUntilSaved } from "../logic/saving.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { slideIn, type Travel } from "../ui/motion.ts";
import { scrollChevrons } from "../ui/scroll-chevrons.ts";
import { keepLinked } from "../ui/term.ts";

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
  /** Leave for now: its words, said to a screen reader, and what it does. Everything is saved already. */
  readonly leave?: { readonly label: string; readonly run: () => void };
  /** The Waystone words that may be underlined on a step (ADR-0026): those already taught. */
  readonly words?: (step: string) => readonly string[];
  /** "onboarding", "quarterly" or "yearly": the first half of a step's id in the dev tools' change list. */
  readonly kind?: string;
}

/**
 * DEV-TOOLS (ADR-0029): the step on screen, and how to draw it again after
 * saving it, so Edit words can be turned on and off inside a meeting without
 * leaving it; and its id and name, for a flag on it (`quarterly/question:2`).
 * Never set in a build for real use.
 */
export const devStep: { current: { article: HTMLElement; redraw: () => Promise<void>; screen: string; name: string | null } | null } = { current: null };

export async function runSteps(stepper: Stepper, start: string): Promise<void> {
  const { screen, client, meetingId } = stepper;
  /** Which way the last move went: the next step slides in from that side. */
  let travel: Travel = "forward";
  /** What the arrow keys do on the step on screen. */
  let keys: { article: HTMLElement; back: (() => void) | null; next: () => void } | null = null;
  let moving = false;
  /** Stops the step on screen being saved when the window closes (`logic/saving.ts`). */
  let forgetStep: (() => void) | null = null;

  const onKey = (event: KeyboardEvent) => {
    if (!screen.isConnected) return window.removeEventListener("keydown", onKey);
    // Only while the step's card is on screen: not on what a finished meeting shows next.
    if (!keys?.article.isConnected || moving || document.querySelector("dialog[open]")) return;
    if (plainEnter(event)) return onEnter(event);
    const move = arrowMove(event, keyTarget(event.target));
    const run = move === "back" ? keys.back : move === "next" ? keys.next : null;
    if (!run) return;
    event.preventDefault();
    run();
  };
  window.addEventListener("keydown", onKey);

  /**
   * Enter in a one-line field on the step: on to the next empty field, or
   * Continue. A form's field with words in it keeps its own Enter (an area
   * added, a goal kept); empty, it goes on like any other.
   */
  const onEnter = (event: KeyboardEvent) => {
    const target = event.target;
    if (!keys || !(target instanceof HTMLInputElement) || !isTextField(target) || !keys.article.contains(target)) return;
    if (target.form && target.value.trim()) return;
    const fields = textFields(keys.article);
    const at = fields.indexOf(target);
    if (at < 0) return;
    event.preventDefault();
    const move = enterMove(fields.map((f) => f.value.trim() !== ""), at);
    if (move === "next") keys.next();
    else fields[move]!.focus();
  };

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
    async function leave(target: string | null, check: boolean, jump = false): Promise<void> {
      travel = check || jump ? "forward" : "back";
      moving = true;
      try {
        await page.save?.();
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
    const words = stepper.words?.(step) ?? [];
    const goBack = back ? () => void leave(back, false) : null;
    const goOn = () => void leave(next, true);
    const article = h(
      "article",
      { class: `step step-${step.replace(/:.*/, "")} panel` },
      page.heading ? h("h1", {}, page.heading) : null,
      (page.lines ?? []).map((line) => h("p", { class: "script" }, line)),
      page.body,
      problem.element,
    );
    // Every Waystone word on the card is linked, its heading, questions and labels too, as the card draws.
    keepLinked(article, words);
    // Back and Continue sit outside the card, so they never scroll away with it.
    // Plain, they are arrows only; a Continue with its own words keeps them.
    const onward = page.nextText ?? (page.nextStep ? t("stepper.back-to-review") : null);
    const frame = h(
      "div",
      { class: "slide-frame" },
      stepper.leave ? h("div", { class: "leave-corner" }, button(stepper.leave.label, stepper.leave.run, { icon: SquareArrowLeftExit, iconOnly: true, className: "icon-button" })) : null,
      h("div", { class: "slide-side slide-side-back" }, goBack ? button(t("stepper.back"), goBack, { icon: ArrowLeft, iconOnly: true, className: "icon-button step-arrow" }) : null),
      article,
      h(
        "div",
        { class: "slide-side step-onward" },
        onward
          ? button(onward, goOn, { icon: ArrowRight, className: page.quietNext ? "button quiet" : "button" })
          : button(t("stepper.continue"), goOn, { icon: ArrowRight, iconOnly: true, className: "icon-button step-arrow step-next" }),
        page.aside ?? null,
      ),
    );
    fill(screen, frame);
    // The card scrolls when it must (the Meeting report slide): its chevrons say so.
    scrollChevrons(article);
    keys = { article, back: goBack, next: goOn };
    // Closing the window saves the step on screen, as leaving it would.
    forgetStep?.();
    forgetStep = keepUntilSaved(async () => {
      if (article.isConnected) await page.save?.();
    });
    if (arrived) slideIn(article, travel);
    // DEV-TOOLS (ADR-0029): temporary.
    if (import.meta.env.DEV) devStep.current = { article, redraw: async () => (await page.save?.(), await draw(step, false)), screen: `${stepper.kind ?? "meeting"}/${step}`, name: page.heading ?? null };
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
  if (target.closest("[role=slider], [role=radiogroup], [role=listbox], [role=combobox], [role=menu], [role=grid]")) return "arrows";
  return "other";
}

const TEXT_TYPES = new Set(["text", "number", "search", "email", "url", "tel"]);

/** A field words are typed into, on one line: not a checkbox, a date, a button. */
function isTextField(input: HTMLInputElement): boolean {
  return TEXT_TYPES.has(input.type) && !input.disabled && !input.readOnly;
}

/** The text fields on a step, one line or several, in the order they sit: what Enter moves between. */
function textFields(article: HTMLElement): (HTMLInputElement | HTMLTextAreaElement)[] {
  return [...article.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].filter(
    (f) => (f instanceof HTMLTextAreaElement ? !f.disabled && !f.readOnly : isTextField(f)) && !f.closest("[hidden]"),
  );
}
