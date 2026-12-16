/**
 * Closing Waystone mid-meeting, then opening it again (ADR-0014): the same
 * meeting reopens at the same step, with everything typed on it kept, even
 * what was typed a moment before the window closed, before the pause that
 * saves it.
 *
 * Real pieces throughout: the stepper every meeting runs in, a question's
 * screen and its autosave, the close handler `main.ts` gives the window
 * (`saveBeforeClosing`), and where a meeting resumes (`resumeMeeting`). The
 * shell is an in-memory stand-in that keeps what is sent to it, as the
 * database would across a restart; the window is a stand-in that runs the
 * close handler and then closes, as Tauri's does. Invented example text; the
 * question is the questionnaire's own.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { Client } from "../../app/src/data/client.ts";
import { contentText } from "../../app/src/logic/content-files.ts";
import { parsePrompts } from "../../app/src/logic/content.ts";
import { resumeMeeting } from "../../app/src/logic/meetings.ts";
import { saveBeforeClosing } from "../../app/src/logic/saving.ts";
import { runSteps, type Page } from "../../app/src/screens/stepper.ts";
import { writingStep } from "../../app/src/screens/shared-steps.ts";
import { h } from "../../app/src/ui/dom.ts";

afterEach(() => document.body.replaceChildren());

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** What the database keeps, across a close. */
function shell() {
  const kept = {
    steps: [] as { meetingId: string; step: string; reachedAt: string }[],
    answers: [] as { meetingId: string; bucket: string; prompt: string; answer: string }[],
    reasons: new Map<string, string>(),
  };
  let n = 0;
  const client = {
    reachStep: async (meetingId: string, step: string) => {
      const reached = { step, reachedAt: `2027-03-24T10:00:${String(n++).padStart(2, "0")}.000Z` };
      kept.steps.push({ meetingId, ...reached });
      return reached;
    },
    listAnswers: async (meetingId: string) => kept.answers.filter((a) => a.meetingId === meetingId),
    saveAnswer: async (meetingId: string, bucket: string, prompt: string, answer: string) => {
      kept.answers = kept.answers.filter((a) => !(a.meetingId === meetingId && a.prompt === prompt));
      kept.answers.push({ meetingId, bucket, prompt, answer });
    },
  } as unknown as Client;
  return { kept, client };
}

/** The window, as Tauri's: a close runs the handler, waits for it, then the window is gone. */
function appWindow() {
  let handler: (() => Promise<void>) | null = null;
  const window = { onCloseRequested: async (h: () => Promise<void>) => void (handler = h) };
  return {
    window,
    close: async (onClosed: () => void) => {
      await handler!();
      onClosed();
    },
  };
}

const prompt = parsePrompts(contentText("meetings/quarterly-questionnaire.txt"))[0]!;
const STEPS = ["opening", "question:0", "reason", "closing"];
const MEETING = "q1-2027";

/**
 * A meeting's stepper on `kept`. "reason" is a step whose field is saved only
 * when the step is left, as a task's or a focus's reason is.
 */
async function openMeeting(client: Client, kept: ReturnType<typeof shell>["kept"]) {
  const screen = h("main", {});
  document.body.replaceChildren(screen);
  const reached = kept.steps.filter((s) => s.meetingId === MEETING).map(({ step, reachedAt }) => ({ step, reachedAt }));
  const pageFor = async (step: string): Promise<Page> => {
    if (step === "question:0") return writingStep(client, MEETING, prompt, "1", []);
    if (step === "reason") {
      const reason = h("input", { type: "text", value: kept.reasons.get(MEETING) ?? "" }) as HTMLInputElement;
      return { body: [reason], save: async () => void kept.reasons.set(MEETING, reason.value) };
    }
    return { body: [] };
  };
  await runSteps({ screen, client, meetingId: MEETING, steps: STEPS, reached, pageFor: (step) => pageFor(step) }, reached.length === 0 ? STEPS[0]! : resumeMeeting(STEPS, reached));
  await settle();
  return screen;
}

const typeInto = (field: HTMLInputElement | HTMLTextAreaElement, text: string) => {
  field.value = text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
};
const onward = (screen: HTMLElement) => screen.querySelector<HTMLButtonElement>(".step-next")!;

describe("closing mid-meeting and opening again", () => {
  it("saves an answer typed a moment before the close, and reopens on that question with it", async () => {
    const { kept, client } = shell();
    const win = appWindow();
    await saveBeforeClosing(win.window);
    let screen = await openMeeting(client, kept);
    onward(screen).click();
    await settle();
    expect(kept.steps.at(-1)!.step).toBe("question:0");

    const field = screen.querySelector("textarea")!;
    typeInto(field, "A quieter quarter than I planned");
    // Still within the pause before it would save itself.
    expect(kept.answers).toEqual([]);
    let closed = false;
    await win.close(() => {
      closed = true;
      // Whatever was not saved by now is lost with the window.
      document.body.replaceChildren();
    });
    expect(closed).toBe(true);
    expect(kept.answers).toEqual([{ meetingId: MEETING, bucket: prompt.bucket, prompt: prompt.text, answer: "A quieter quarter than I planned" }]);

    // Opened again: the same meeting, at the same step, with the answer in its field.
    screen = await openMeeting(client, kept);
    expect(screen.querySelector("textarea")!.value).toBe("A quieter quarter than I planned");
    expect(screen.querySelector("h1")!.textContent).toBe(prompt.text);
  });

  it("saves a field that is kept only on leaving its step, and reopens there with it", async () => {
    const { kept, client } = shell();
    const win = appWindow();
    await saveBeforeClosing(win.window);
    let screen = await openMeeting(client, kept);
    onward(screen).click();
    await settle();
    onward(screen).click();
    await settle();
    expect(kept.steps.at(-1)!.step).toBe("reason");
    typeInto(screen.querySelector("input")!, "Less travel, more sleep");
    expect(kept.reasons.has(MEETING)).toBe(false);
    await win.close(() => document.body.replaceChildren());
    expect(kept.reasons.get(MEETING)).toBe("Less travel, more sleep");

    screen = await openMeeting(client, kept);
    expect(kept.steps.at(-1)!.step).toBe("reason");
    expect(screen.querySelector("input")!.value).toBe("Less travel, more sleep");
  });

  it("closes even if a save never answers", async () => {
    const { saveEverythingWithin, keepUntilSaved } = await import("../../app/src/logic/saving.ts");
    const forget = keepUntilSaved(() => new Promise(() => {}));
    try {
      expect(await saveEverythingWithin(20)).toBe(false);
    } finally {
      forget();
    }
    expect(await saveEverythingWithin(20)).toBe(true);
  });
});
