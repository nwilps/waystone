/**
 * Steps the onboarding and the meetings share: a reflection or question with
 * its follow-ups (ADR-0026), a memory prompt (ADR-0024), and the trajectory
 * from the 30-year vision down to the stepping stones, by stage (ADR-0012,
 * ADR-0025). At a meeting, a change to the trajectory needs a
 * reason (ADR-0005); while it is first being set up, it doesn't.
 */
import type { Client } from "../data/client.ts";
import type { Level, MemorySpot, StoneStage, TrajectoryItem } from "../data/types.ts";
import { fieldsOf, type Prompt } from "../logic/content.ts";
import { copyFrom } from "../logic/copy.ts";
import { memoryText } from "../logic/memories.ts";
import { ABOVE, STAGE_ENDS, STONES_PER_STAGE, markText, stonesOf, wholeMark, type Mark } from "../logic/trajectory.ts";
import { latest } from "../logic/versions.ts";
import { autosave, fill, h, note } from "../ui/dom.ts";
import { markScene } from "../ui/scenes.ts";
import { memoryField, writingField } from "../ui/writing.ts";
import type { Page } from "./stepper.ts";

export type { Mark };

const t = copyFrom("interface/shared.txt");

export const MARK_WORDS: Readonly<Record<Mark, string>> = {
  get vision() { return t("trajectory.vision"); },
  get "ten-year"() { return t("trajectory.ten-year"); },
  get "five-year"() { return t("trajectory.five-year"); },
};

/** The whole-life words of a vision or mark. */
export const currentText = (items: readonly TrajectoryItem[], kind: Mark) => markText(items, kind);

/** What the step above said, so each step down works backward from it (ADR-0012). */
export function quoted(label: string, text: string): HTMLElement | null {
  return text ? h("blockquote", { class: "above" }, h("span", { class: "chips-label" }, label), h("p", { "data-own": true }, text)) : null;
}

/** Where a change is being made: its date, and at a meeting, the meeting. */
export interface Where {
  readonly effectiveOn: string;
  /** Set at a meeting, where every change needs a reason. */
  readonly meetingId?: string | null;
  /** Reason given to removals while first setting up (no meeting). */
  readonly setupReason?: string;
}

/** An area as the trajectory steps need it. */
export interface AreaLine {
  readonly id: string;
  readonly name: string;
  readonly level: Level;
}

/** A "why" line for a meeting's changes; null outside a meeting. */
function whyField(where: Where): HTMLInputElement | null {
  return where.meetingId ? h("input", { type: "text", class: "wide", "aria-label": t("trajectory.why-label"), placeholder: t("trajectory.why-placeholder") }) : null;
}

/**
 * One reflection or question on its screen: the question as the heading,
 * then a field for it and one for each follow-up, each saved as its own
 * answer as it is typed. A drawn screen's heading isn't a field; its fields
 * are the ones drawn for this meeting (`fields`).
 */
export async function writingStep(client: Client, meetingId: string, prompt: Prompt, progress: string, lines: readonly string[], fields: readonly string[] = fieldsOf(prompt)): Promise<Page> {
  const answers = await client.listAnswers(meetingId);
  const savers: { flush: () => Promise<void> }[] = [];
  const boxes = fields.map((field, i) => {
    const text = writingField({ "aria-label": field, value: answers.find((a) => a.prompt === field)?.answer ?? "" });
    const saver = autosave((value: string) => client.saveAnswer(meetingId, prompt.bucket, field, value));
    text.addEventListener("input", () => saver.change(text.value));
    text.addEventListener("blur", () => void saver.flush());
    savers.push(saver);
    // The question is the heading; each follow-up carries its own words.
    if (i === 0 && prompt.draw === null) return text;
    return h("label", { class: "field stacked follow-up" }, h("span", {}, field), text);
  });
  return {
    heading: prompt.text,
    lines,
    // Where it is among the questions, at the foot of the card (Noah, 2026-12-14).
    body: [h("div", { class: "fields" }, boxes), h("p", { class: "progress progress-foot" }, progress)],
    save: async () => void (await Promise.all(savers.map((s) => s.flush()))),
  };
}

/**
 * A memory prompt (ADR-0024): one sentence, in a field as wide as the card,
 * with its count dim in the corner. What is written is kept as the prompt's memory; left empty,
 * or emptied, there is none, so going on with nothing written passes it by.
 */
export async function memoryStep(client: Client, meetingId: string, spot: MemorySpot, heading: string | undefined, lines: readonly string[]): Promise<Page> {
  const mine = () => client.listMemories(meetingId).then((all) => all.find((m) => m.spotId === spot.id) ?? null);
  let saved = await mine();
  const { element, field } = memoryField(t("memory.field-label"), saved?.text ?? "");
  const keep = async () => {
    const text = memoryText(field.value);
    if (!text) {
      if (saved) await client.removeMemory(saved.id);
      saved = null;
      return;
    }
    // One memory per prompt: adding again rewrites it.
    if (!saved || saved.text !== text) saved = await client.addMemory({ meetingId, spotId: spot.id, text });
  };
  return { heading, lines, body: [element], save: keep };
}

// ---------------------------------------------------------------- the trajectory

/**
 * The vision, or the 10-year or 5-year mark (ADR-0025): one field, growing
 * as it is written, and the mark's picture at the foot (Noah, 2026-12-14).
 * A line kept for an area before then shows in the field under the
 * whole-life words, and becomes part of them once the words are changed
 * (`wholeMark`). Nothing is required.
 */
export async function trajectoryStep(client: Client, kind: Mark, where: Where, heading: string | undefined, lines: readonly string[], ageLine: string | null, areas: readonly AreaLine[]): Promise<Page> {
  const items = await client.listTrajectory();
  const key = `${where.meetingId ?? "onboarding"}:${kind}`;
  const above = ABOVE[kind];
  const areaLine = (area: string, text: string) => t("trajectory.area-line", { area, text });
  const saved = wholeMark(items, kind, areas, areaLine);
  const draft = await client.getDraft(key);
  const field = writingField({ "aria-label": MARK_WORDS[kind], value: draft === null ? saved.text : wholeMark(items, kind, areas, areaLine, draft).text });
  const keep = autosave((value: string) => client.saveDraft(key, value));
  field.addEventListener("input", () => keep.change(field.value));
  const why = whyField(where);
  // Emptied, the whole-life words stay as they were, as before: only an area's lines are let go.
  const changed = () => {
    const text = field.value.trim();
    return text !== saved.text && (text !== "" || saved.folded.length > 0);
  };
  return {
    heading,
    lines,
    body: [
      above ? quoted(MARK_WORDS[above], markText(items, above)) : null,
      ageLine ? h("p", { class: "age" }, ageLine) : null,
      field,
      why ? h("label", { class: "field" }, `${t("trajectory.why")} `, why) : null,
      markScene(kind),
    ],
    save: async () => {
      await keep.flush();
      if (!changed()) return void (await client.saveDraft(key, null));
      // Going Back keeps the draft; a version is written only with its reason.
      if (why && !why.value.trim()) return;
      const reason = why?.value.trim() || null;
      const meetingId = where.meetingId ?? null;
      const text = field.value.trim();
      const whole = items.find((i) => i.kind === kind && (i.categoryId ?? null) === null);
      if (text && text !== markText(items, kind)) {
        await client.saveTrajectoryVersion({ itemId: whole?.id ?? null, kind, categoryId: null, text, effectiveOn: where.effectiveOn, reason, meetingId });
      }
      // The areas' own lines are in the words now: set aside, with why (at a meeting) or as setup.
      for (const item of saved.folded) {
        await client.saveTrajectoryVersion({ itemId: item.id, kind, categoryId: item.categoryId ?? null, text: latest(item)!.text, effectiveOn: where.effectiveOn, retired: true, reason: reason ?? where.setupReason ?? null, meetingId });
      }
      await client.saveDraft(key, null);
    },
    ready: async () => (why && changed() && !why.value.trim() ? t("trajectory.say-why") : null),
  };
}

/**
 * One stage of stepping stones (ADR-0025): up to three stone-shaped fields
 * laid along a path between the stage's two marks, quoted at either end,
 * the further one at the top. An empty field is no stone; emptying one sets
 * it aside. Fewer than three is fine; a fourth is never offered. The mark
 * at the top, if it isn't written, is said plainly (ADR-0028); `examples`
 * puts a short one under each field.
 */
export async function stonesStep(client: Client, stage: StoneStage, where: Where, heading: string | undefined, lines: readonly string[], hint: string | null, examples: readonly string[] = []): Promise<Page> {
  const problem = note();
  const why = whyField(where);
  const ends = STAGE_ENDS[stage];
  let items = await client.listTrajectory();
  // Stones from before the limit stay, all of them; new ones only fill up to three.
  const live = stonesOf(items, stage);
  const slots = Math.max(STONES_PER_STAGE, live.length);
  const reason = (): string | null | false => {
    if (!why) return null;
    if (!why.value.trim()) return false;
    return why.value.trim();
  };
  let chain: Promise<unknown> = Promise.resolve();
  const fields = Array.from({ length: slots }, (_, i) => {
    let stone: TrajectoryItem | null = live[i] ?? null;
    const input = h("input", { type: "text", class: "wide stone-field", "aria-label": t("stones.label", { number: i + 1 }), placeholder: t("stones.placeholder"), value: stone ? latest(stone)!.text : "" });
    const example = examples[i] ? h("span", { class: "quiet stone-example" }, examples[i]) : null;
    const apply = async () => {
      const text = input.value.trim();
      const was = stone ? latest(stone)!.text : "";
      if (text === was) return;
      const why = reason();
      if (why === false) return problem.say(t("stones.say-why"));
      if (text) {
        stone = await client.saveTrajectoryVersion({ itemId: stone?.id ?? null, kind: "stepping-stone", stage, text, position: stone ? latest(stone)!.position : i, effectiveOn: where.effectiveOn, reason: why, meetingId: where.meetingId ?? null });
      } else if (stone) {
        await client.saveTrajectoryVersion({ itemId: stone.id, kind: "stepping-stone", stage, text: was, position: latest(stone)!.position, effectiveOn: where.effectiveOn, retired: true, reason: why ?? where.setupReason ?? null, meetingId: where.meetingId ?? null });
        stone = null;
      }
      problem.say(null);
    };
    const run = () => (chain = chain.then(apply).catch((e) => problem.say(e instanceof Error ? e.message : String(e))));
    input.addEventListener("change", () => void run());
    return { input, example, run };
  });
  items = await client.listTrajectory();
  // The path's near end, today, isn't named: the nearest stone is just above where it begins.
  const endQuote = (mark: Mark | null) => (mark ? quoted(MARK_WORDS[mark], markText(items, mark)) ?? h("p", { class: "quiet path-end" }, MARK_WORDS[mark]) : null);
  // The mark the stones lead to, unwritten: said plainly at the top, not just named.
  const topQuote = (mark: Mark | null) => (mark && !markText(items, mark) ? h("p", { class: "quiet path-end" }, t("stones.mark-missing", { mark: MARK_WORDS[mark] })) : endQuote(mark));
  return {
    heading,
    lines: hint ? [...lines, hint] : lines,
    body: [
      h(
        "div",
        { class: `stone-path stage-${stage}` },
        topQuote(ends.to),
        // The furthest stone at the top, the nearest just above where the path begins.
        h("ol", { class: "stones", reversed: true }, [...fields].reverse().map((f) => h("li", { class: "stone-slot" }, f.example ? h("span", { class: "stone-field-with-example" }, f.input, f.example) : f.input))),
        endQuote(ends.from),
      ),
      why ? h("label", { class: "field" }, `${t("stones.why")} `, why) : null,
      problem.element,
    ],
    save: async () => {
      for (const f of fields) f.run();
      await chain;
    },
    ready: async () => (problem.element.textContent ? problem.element.textContent : null),
  };
}

/** A bare list of what a stage holds, for a review or the path. */
export function stoneList(items: readonly TrajectoryItem[], stage: StoneStage): HTMLElement {
  const stones = stonesOf(items, stage);
  const list = h("ul", { class: "plan-list" });
  fill(list, stones.length === 0 ? h("li", { class: "quiet" }, t("stones.none")) : stones.map((s) => h("li", { "data-own": true }, latest(s)!.text)));
  return list;
}
