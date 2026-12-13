/**
 * A step that pages within itself, one area a page (ADR-0018, ADR-0026): the
 * onboarding's felt scores and goals, a meeting's felt scores. Back and
 * Continue move between the pages; each page shown is recorded as
 * `step:N`, so it reopens there (ADR-0014).
 */
import type { Client } from "../data/client.ts";
import type { StepReached } from "../data/types.ts";
import { pageOf, pageStep } from "../logic/onboarding.ts";
import { fill, h } from "../ui/dom.ts";
import { slideIn } from "../ui/motion.ts";
import type { Page } from "./stepper.ts";

/** One page's content, and what happens on leaving it. */
export interface PagePart {
  readonly body: (Node | null)[];
  readonly save?: () => Promise<void>;
  readonly ready?: () => Promise<string | null>;
}

export async function pagedStep(options: {
  readonly client: Client;
  readonly meetingId: string;
  readonly name: string;
  readonly steps: readonly string[];
  readonly reached: StepReached[];
  /** The page to open on (an Edit button's); otherwise the one it was left on. */
  readonly start: number | null;
  readonly count: () => Promise<number>;
  /** Draws page `index`; `redraw` draws it again, `move` goes to another (past the last leaves the step). */
  readonly render: (index: number, redraw: () => Promise<void>, move: (to: number) => Promise<void>) => Promise<PagePart>;
  /** Leaves the step from any page, the way Continue on the last one would. */
  readonly onward: () => Promise<void>;
}): Promise<Page> {
  const { client, meetingId, name } = options;
  const container = h("div", { class: `paged paged-${name}` });
  let total = await options.count();
  let index = Math.max(0, Math.min(options.start ?? pageOf(options.steps, options.reached, name, total), total - 1));
  let part: PagePart | null = null;
  const record = async () => void options.reached.push(await client.reachStep(meetingId, pageStep(name, index)));
  const draw = async () => {
    total = await options.count();
    part = await options.render(index, draw, move);
    fill(container, part.body);
  };
  async function move(to: number): Promise<void> {
    await part?.save?.();
    if (to >= total) return options.onward();
    const travel = to < index ? "back" : "forward";
    index = to;
    await record();
    await draw();
    slideIn(container, travel);
    container.scrollIntoView?.({ block: "start" });
    container.querySelector<HTMLElement>("textarea, input, [role=slider]")?.focus();
  }
  await record();
  await draw();
  return {
    body: [container],
    save: async () => void (await part?.save?.()),
    ready: async () => (await part?.ready?.()) ?? null,
    advance: async () => (index + 1 < total ? (await move(index + 1), true) : false),
    retreat: async () => (index > 0 ? (await move(index - 1), true) : false),
  };
}
