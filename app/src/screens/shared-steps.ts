/**
 * Steps the onboarding and the meetings share: a written answer to one
 * question, Memories, and the trajectory from the 30-year vision down to the
 * stepping stones (ADR-0012). At a meeting, a change to the trajectory needs
 * a reason (ADR-0005); while it is first being set up, it doesn't.
 */
import { Plus, X } from "lucide";
import type { Client } from "../data/client.ts";
import type { Prompt } from "../logic/content.ts";
import type { TrajectoryItem, TrajectoryKind } from "../data/types.ts";
import { latest } from "../logic/versions.ts";
import { autosave, button, fill, h, note } from "../ui/dom.ts";
import type { Page } from "./stepper.ts";

export type Mark = Exclude<TrajectoryKind, "stepping-stone">;

export const MARK_WORDS: Readonly<Record<Mark, string>> = {
  vision: "Your 30-year vision",
  "ten-year": "Your 10-year mark",
  "five-year": "Your 5-year mark",
};

const ABOVE: Partial<Record<TrajectoryKind, Mark>> = {
  "ten-year": "vision",
  "five-year": "ten-year",
  "stepping-stone": "five-year",
};

export const currentText = (items: readonly TrajectoryItem[], kind: TrajectoryKind) => {
  const item = items.find((i) => i.kind === kind);
  return item ? latest(item)?.text ?? "" : "";
};

/** What the step above said, so each step down works backward from it (ADR-0012). */
function aboveNote(items: readonly TrajectoryItem[], kind: TrajectoryKind): HTMLElement | null {
  const above = ABOVE[kind];
  const text = above ? currentText(items, above) : "";
  return above && text ? h("blockquote", { class: "above" }, h("span", { class: "chips-label" }, MARK_WORDS[above]), h("p", {}, text)) : null;
}

/** Where a change is being made: its date, and at a meeting, the meeting. */
export interface Where {
  readonly effectiveOn: string;
  /** Set at a meeting, where every change needs a reason. */
  readonly meetingId?: string | null;
  /** Reason given to removals while first setting up (no meeting). */
  readonly setupReason?: string;
}

/** A "why" line for a meeting's changes; null outside a meeting. */
function whyField(where: Where): HTMLInputElement | null {
  return where.meetingId ? h("input", { type: "text", class: "wide", "aria-label": "Why it changed", placeholder: "Why it changed (it goes in the report)" }) : null;
}

/** One question, written out, saved as it is typed. */
export async function writingStep(client: Client, meetingId: string, prompt: Prompt, progress: string, lines: readonly string[]): Promise<Page> {
  const answers = await client.listAnswers(meetingId);
  const text = h("textarea", { class: "writing", rows: 14, "aria-label": prompt.text, value: answers.find((a) => a.prompt === prompt.text)?.answer ?? "" });
  const saver = autosave((value: string) => client.saveAnswer(meetingId, prompt.bucket, prompt.text, value));
  text.addEventListener("input", () => saver.change(text.value));
  text.addEventListener("blur", () => void saver.flush());
  return { heading: prompt.text, lines, body: [h("p", { class: "progress" }, progress), text], save: saver.flush };
}

/** Memories (ADR-0012): one line per moment. */
export async function memoriesStep(client: Client, meetingId: string, lines: readonly string[]): Promise<Page> {
  const list = h("ul", { class: "memories" });
  const problem = note();
  const draw = async () => {
    const memories = await client.listMemories(meetingId);
    fill(
      list,
      memories.map((m) => {
        const line = h("input", { type: "text", class: "wide", value: m.text, "aria-label": "A memory" });
        line.addEventListener("change", () => {
          if (line.value.trim()) void client.editMemory(m.id, line.value).catch((e) => problem.say(String(e)));
        });
        return h("li", {}, line, button("Remove", async () => (await client.removeMemory(m.id), draw()), { icon: X, iconOnly: true, className: "icon-button" }));
      }),
    );
  };
  const add = h("input", { type: "text", class: "wide", "aria-label": "A new memory", placeholder: "A moment, in one line", autofocus: true });
  const form = h("form", { class: "inline-form" }, add, button("Add", () => undefined, { icon: Plus, type: "submit" }));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!add.value.trim()) return;
    try {
      await client.addMemory(meetingId, add.value);
      add.value = "";
      problem.say(null);
      await draw();
    } catch (error) {
      problem.say(String(error));
    }
  });
  await draw();
  return {
    lines,
    body: [list, form, problem.element],
    // A line typed but not added yet is a memory too.
    save: async () => {
      if (add.value.trim()) {
        await client.addMemory(meetingId, add.value);
        add.value = "";
      }
    },
  };
}

/** The vision, or the 10-year or 5-year mark: text kept as a draft while typed (ADR-0014). */
export async function trajectoryStep(client: Client, kind: Mark, where: Where, lines: readonly string[], ageLine: string | null): Promise<Page> {
  const items = await client.listTrajectory();
  const saved = currentText(items, kind);
  const key = `${where.meetingId ?? "onboarding"}:${kind}`;
  const text = h("textarea", { class: "writing", rows: 8, "aria-label": MARK_WORDS[kind], value: (await client.getDraft(key)) ?? saved });
  const saver = autosave((value: string) => client.saveDraft(key, value));
  text.addEventListener("input", () => saver.change(text.value));
  const why = whyField(where);
  const changed = () => text.value.trim() !== "" && text.value.trim() !== saved;
  return {
    heading: MARK_WORDS[kind],
    lines,
    body: [aboveNote(items, kind), ageLine ? h("p", { class: "age" }, ageLine) : null, text, why ? h("label", { class: "field" }, "Why ", why) : null],
    save: async () => {
      await saver.flush();
      // Going Back keeps the draft; a version is written only with its reason.
      if (changed() && (!why || why.value.trim())) {
        await client.saveTrajectoryVersion({ itemId: null, kind, text: text.value.trim(), effectiveOn: where.effectiveOn, reason: why?.value.trim() || null, meetingId: where.meetingId ?? null });
      }
      if (!changed() || !why || why.value.trim()) await client.saveDraft(key, null);
    },
    ready: async () => (why && changed() && !why.value.trim() ? "Say why it changed, so the record shows it." : null),
  };
}

/** The stepping stones: big things between here and the 5-year mark. */
export async function steppingStonesStep(client: Client, where: Where, lines: readonly string[]): Promise<Page> {
  const items = await client.listTrajectory();
  const list = h("ol", { class: "stones" });
  const problem = note();
  const why = whyField(where);
  /** At a meeting, the reason for a change; outside one, what the setup gives. */
  const reason = (): { reason: string | null } | null => {
    if (!why) return { reason: null };
    if (!why.value.trim()) {
      problem.say("Say why first, so the record shows it.");
      return null;
    }
    problem.say(null);
    return { reason: why.value.trim() };
  };
  const stones = async () =>
    (await client.listTrajectory())
      .filter((i) => i.kind === "stepping-stone" && latest(i) && !latest(i)!.retired)
      .sort((a, b) => latest(a)!.position - latest(b)!.position);
  const draw = async () => {
    fill(
      list,
      (await stones()).map((stone) => {
        const v = latest(stone)!;
        const line = h("input", { type: "text", class: "wide", value: v.text, "aria-label": "A stepping stone" });
        line.addEventListener("change", () => {
          if (!line.value.trim() || line.value.trim() === v.text) return;
          const r = reason();
          if (!r) return;
          void client
            .saveTrajectoryVersion({ itemId: stone.id, kind: "stepping-stone", text: line.value, position: v.position, effectiveOn: where.effectiveOn, ...r, meetingId: where.meetingId ?? null })
            .catch((e) => problem.say(String(e)));
        });
        return h(
          "li",
          {},
          line,
          button("Remove", async () => {
            const r = why ? reason() : { reason: where.setupReason ?? null };
            if (!r) return;
            await client.saveTrajectoryVersion({ itemId: stone.id, kind: "stepping-stone", text: v.text, position: v.position, effectiveOn: where.effectiveOn, retired: true, ...r, meetingId: where.meetingId ?? null });
            await draw();
          }, { icon: X, iconOnly: true, className: "icon-button" }),
        );
      }),
    );
  };
  const add = h("input", { type: "text", class: "wide", "aria-label": "A new stepping stone", placeholder: "A big thing to get done", autofocus: true });
  const addStone = async () => {
    if (!add.value.trim()) return;
    const r = reason();
    if (!r) throw new Error("Say why first, so the record shows it.");
    const position = (await stones()).reduce((max, s) => Math.max(max, latest(s)!.position + 1), 0);
    await client.saveTrajectoryVersion({ itemId: null, kind: "stepping-stone", text: add.value, position, effectiveOn: where.effectiveOn, ...r, meetingId: where.meetingId ?? null });
    add.value = "";
    await draw();
  };
  const form = h("form", { class: "inline-form" }, add, button("Add", () => undefined, { icon: Plus, type: "submit" }));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    addStone().catch((error) => problem.say(error instanceof Error ? error.message : String(error)));
  });
  await draw();
  return {
    heading: "Stepping stones",
    lines,
    body: [aboveNote(items, "stepping-stone"), why ? h("label", { class: "field" }, "Why ", why) : null, list, form, problem.element],
    save: addStone,
  };
}
