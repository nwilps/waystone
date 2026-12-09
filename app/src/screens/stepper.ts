/**
 * The frame every meeting runs in, the onboarding included: one step on the
 * screen at a time, Back and Continue, and every step reached recorded, so an
 * unfinished meeting reopens at the exact step it was left on (ADR-0014).
 */
import { ArrowLeft, ArrowRight } from "lucide";
import type { Client } from "../data/client.ts";
import type { StepReached } from "../data/types.ts";
import { button, fill, h, note } from "../ui/dom.ts";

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
}

export interface Stepper {
  readonly screen: HTMLElement;
  readonly client: Client;
  readonly meetingId: string;
  readonly steps: readonly string[];
  /** Every step reached so far; the stepper adds to it. */
  readonly reached: StepReached[];
  /** The page for a step. `arrived` is true when it was just reached by Continue. */
  readonly pageFor: (step: string, arrived: boolean) => Promise<Page>;
  /** A small line above the heading ("Day one: looking back"). */
  readonly label?: (step: string) => string | null;
  /** Extra controls in the corner (Leave for now). */
  readonly corner?: () => Node | null;
}

export async function runSteps(stepper: Stepper, start: string): Promise<void> {
  const { screen, client, meetingId, steps } = stepper;

  const go = async (step: string) => {
    stepper.reached.push(await client.reachStep(meetingId, step));
    await draw(step, true);
  };

  const draw = async (step: string, arrived: boolean) => {
    const page = await stepper.pageFor(step, arrived);
    const problem = note();
    const index = steps.indexOf(step);
    const back = index > 0 ? steps[index - 1]! : null;
    const next = index >= 0 && index + 1 < steps.length ? steps[index + 1]! : null;
    const leave = async (target: string | null, check: boolean) => {
      try {
        await page.save?.();
        if (check) {
          const missing = (await page.ready?.()) ?? null;
          if (missing) return problem.say(missing);
        }
        if (target === null || (check && page.finish)) {
          await page.finish?.();
          return;
        }
        await go(target);
      } catch (error) {
        problem.say(String(error));
      }
    };
    const label = stepper.label?.(step) ?? null;
    fill(
      screen,
      h(
        "article",
        { class: `step step-${step.replace(/:.*/, "")}` },
        stepper.corner?.() ?? null,
        label ? h("p", { class: "step-day" }, label) : null,
        page.heading ? h("h1", {}, page.heading) : null,
        (page.lines ?? []).map((line) => h("p", { class: "script" }, line)),
        page.body,
        h(
          "footer",
          { class: "step-footer" },
          back ? button("Back", () => void leave(back, false), { icon: ArrowLeft, className: "button quiet" }) : h("span", {}),
          button(page.nextText ?? "Continue", () => void leave(next, true), { icon: ArrowRight }),
        ),
        problem.element,
      ),
    );
    screen.querySelector<HTMLElement>("[autofocus], textarea, input")?.focus();
    page.shown?.();
  };

  if (stepper.reached.length === 0) await go(start);
  else await draw(start, false);
}
