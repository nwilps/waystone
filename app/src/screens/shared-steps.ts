/**
 * Steps the onboarding and the meetings share: a reflection or question with
 * its follow-ups (ADR-0026), a memory prompt (ADR-0024), and the trajectory
 * from the 30-year vision down to the stepping stones, by area and by stage
 * (ADR-0012, ADR-0025). At a meeting, a change to the trajectory needs a
 * reason (ADR-0005); while it is first being set up, it doesn't.
 */
import { Flag, Mountain, Plus, Stone, Sunrise } from "lucide";
import type { Client } from "../data/client.ts";
import type { Level, MemorySpot, StoneStage, TrajectoryItem } from "../data/types.ts";
import { fieldsOf, type Prompt } from "../logic/content.ts";
import { copyFrom } from "../logic/copy.ts";
import { MEMORY, memoryCount, memoryText, nudgeWords } from "../logic/memories.ts";
import { ABOVE, STAGE_ENDS, STONES_PER_STAGE, areaLineShown, markText, stonesOf, type Mark } from "../logic/trajectory.ts";
import { latest } from "../logic/versions.ts";
import { autosave, button, fill, h, icon, note } from "../ui/dom.ts";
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
  return text ? h("blockquote", { class: "above" }, h("span", { class: "chips-label" }, label), h("p", {}, text)) : null;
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
  const many = fields.length > 1 || prompt.draw !== null;
  const boxes = fields.map((field, i) => {
    const text = h("textarea", { class: many ? "writing short" : "writing", rows: many ? 4 : 10, "aria-label": field, value: answers.find((a) => a.prompt === field)?.answer ?? "" });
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
    body: [h("p", { class: "progress" }, progress), h("div", { class: "fields" }, boxes)],
    save: async () => void (await Promise.all(savers.map((s) => s.flush()))),
  };
}

/**
 * A memory prompt (ADR-0024): one sentence, a nudge toward a kind of memory,
 * and a quiet way past it. What is written is kept as the prompt's memory;
 * emptied, it is let go. Any memory can be kept off the dashboard.
 */
export async function memoryStep(client: Client, meetingId: string, spot: MemorySpot, heading: string | undefined, lines: readonly string[]): Promise<Page> {
  const mine = () => client.listMemories(meetingId).then((all) => all.find((m) => m.spotId === spot.id) ?? null);
  let saved = await mine();
  const field = h("textarea", { class: "writing memory-field", rows: 3, maxLength: MEMORY.maxLength, "aria-label": t("memory.field-label"), value: saved?.text ?? "" });
  const count = h("p", { class: "quiet memory-count", "aria-live": "polite" });
  const showCount = () => (count.textContent = memoryCount(field.value.length) ?? "");
  field.addEventListener("input", () => {
    // A line break can't be kept: one sentence is one line. Corrected quietly.
    if (/\n/.test(field.value)) field.value = field.value.replace(/\s*\n\s*/g, " ");
    showCount();
  });
  showCount();
  const hidden = h("input", { type: "checkbox", checked: saved ? !saved.onDashboard : false });
  const keep = async () => {
    const text = memoryText(field.value);
    if (!text) {
      if (saved) await client.removeMemory(saved.id);
      saved = null;
      return;
    }
    const shown = !hidden.checked;
    // One memory per prompt: adding again rewrites it.
    if (!saved || saved.text !== text) saved = await client.addMemory({ meetingId, spotId: spot.id, text, onDashboard: shown });
    if (saved.onDashboard !== shown) {
      await client.setMemoryOnDashboard(saved.id, shown);
      saved = { ...saved, onDashboard: shown };
    }
  };
  return {
    heading,
    lines: [...lines, nudgeWords(spot.nudge)].filter(Boolean),
    body: [field, count, h("label", { class: "field check quiet" }, hidden, ` ${t("memory.not-on-dashboard")}`)],
    save: keep,
    skip: {
      text: t("memory.skip"),
      run: async () => {
        field.value = "";
      },
    },
  };
}

// ---------------------------------------------------------------- the trajectory

/** One field of a mark: the whole-life line, or an area's, kept as a draft while typed (ADR-0014). */
interface MarkField {
  readonly categoryId: string | null;
  readonly saved: string;
  readonly text: HTMLTextAreaElement;
  readonly draft: { change: (value: string) => void; flush: () => Promise<void> };
  readonly key: string;
}

/**
 * The vision, or the 10-year or 5-year mark (ADR-0025): one whole-life field,
 * then an optional line for each area. A Core area's field shows, an
 * Important one's with a lighter prompt, a Light one's is folded until asked
 * for. None is required.
 */
export async function trajectoryStep(client: Client, kind: Mark, where: Where, heading: string | undefined, lines: readonly string[], ageLine: string | null, areas: readonly AreaLine[]): Promise<Page> {
  const items = await client.listTrajectory();
  const base = `${where.meetingId ?? "onboarding"}:${kind}`;
  const above = ABOVE[kind];
  const fields: MarkField[] = [];
  const field = async (categoryId: string | null, label: string, placeholder: string | null) => {
    const saved = markText(items, kind, categoryId);
    const key = categoryId ? `${base}:${categoryId}` : base;
    const text = h("textarea", { class: categoryId ? "writing short" : "writing", rows: categoryId ? 2 : 6, "aria-label": label, placeholder, value: (await client.getDraft(key)) ?? saved });
    const draft = autosave((value: string) => client.saveDraft(key, value));
    text.addEventListener("input", () => draft.change(text.value));
    fields.push({ categoryId, saved, text, draft, key });
    return text;
  };
  const whole = await field(null, MARK_WORDS[kind], null);
  const areaRows = await Promise.all(
    areas.map(async (area) => {
      const shown = areaLineShown(area.level);
      const text = await field(area.id, t("trajectory.area-label", { mark: MARK_WORDS[kind], area: area.name }), shown === "lighter" ? t("trajectory.lighter") : null);
      const aboveLine = above ? markText(items, above, area.id) : "";
      const row = h("label", { class: "field stacked area-line" }, h("span", {}, area.name), aboveLine ? h("span", { class: "quiet" }, aboveLine) : null, text);
      if (shown !== "folded" || text.value.trim()) return row;
      // A Light area's line is folded until asked for.
      const slot = h("div", { class: "area-line-folded" });
      slot.append(
        button(t("trajectory.add-line", { area: area.name }), () => {
          slot.replaceWith(row);
          text.focus();
        }, { icon: Plus, className: "button quiet" }),
      );
      return slot;
    }),
  );
  const why = whyField(where);
  const changes = () =>
    fields.filter((f) => {
      const now = f.text.value.trim();
      return now !== f.saved && (now !== "" || f.categoryId !== null);
    });
  return {
    heading,
    lines,
    body: [
      above ? quoted(MARK_WORDS[above], markText(items, above)) : null,
      ageLine ? h("p", { class: "age" }, ageLine) : null,
      whole,
      areas.length > 0 ? h("div", { class: "area-lines" }, h("p", { class: "quiet" }, t("trajectory.each-area")), areaRows) : null,
      why ? h("label", { class: "field" }, `${t("trajectory.why")} `, why) : null,
    ],
    save: async () => {
      await Promise.all(fields.map((f) => f.draft.flush()));
      const changed = changes();
      // Going Back keeps the drafts; a version is written only with its reason.
      if (why && changed.length > 0 && !why.value.trim()) return;
      const reason = why?.value.trim() || null;
      for (const f of changed) {
        const text = f.text.value.trim();
        const item = items.find((i) => i.kind === kind && (i.categoryId ?? null) === f.categoryId);
        if (text) {
          await client.saveTrajectoryVersion({ itemId: item?.id ?? null, kind, categoryId: f.categoryId, text, effectiveOn: where.effectiveOn, reason, meetingId: where.meetingId ?? null });
        } else if (item) {
          // An area's line emptied: set aside, with why (at a meeting) or as setup.
          await client.saveTrajectoryVersion({ itemId: item.id, kind, categoryId: f.categoryId, text: f.saved, effectiveOn: where.effectiveOn, retired: true, reason: reason ?? where.setupReason ?? null, meetingId: where.meetingId ?? null });
        }
      }
      for (const f of fields) await client.saveDraft(f.key, null);
    },
    ready: async () => (why && changes().length > 0 && !why.value.trim() ? t("trajectory.say-why") : null),
  };
}

/**
 * The shape of the plan as a small picture (ADR-0026): today, then the
 * stepping stones, the 5-year mark, more stones, the 10-year mark, and the
 * far horizon at thirty years.
 */
export function pathDiagram(): HTMLElement {
  const stone = (far: boolean) => h("li", { class: `path-diagram-stone${far ? " far" : ""}` }, icon(Stone));
  const mark = (label: string, node: Parameters<typeof icon>[0]) => h("li", { class: "path-diagram-mark" }, icon(node), h("span", {}, label));
  return h(
    "ol",
    { class: "path-diagram", "aria-label": t("path.label") },
    mark(t("path.today"), Flag),
    stone(false),
    stone(false),
    stone(false),
    mark(t("path.five-years"), Mountain),
    stone(true),
    stone(true),
    stone(true),
    mark(t("path.ten-years"), Mountain),
    mark(t("path.thirty-years"), Sunrise),
  );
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
  const endQuote = (mark: Mark | null) => (mark ? quoted(MARK_WORDS[mark], markText(items, mark)) ?? h("p", { class: "quiet path-end" }, MARK_WORDS[mark]) : h("p", { class: "quiet path-end" }, t("stones.today")));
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
        h("ol", { class: "stones", reversed: true }, [...fields].reverse().map((f) => h("li", { class: "stone-slot" }, icon(Stone), f.example ? h("span", { class: "stone-field-with-example" }, f.input, f.example) : f.input))),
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
  fill(list, stones.length === 0 ? h("li", { class: "quiet" }, t("stones.none")) : stones.map((s) => h("li", {}, latest(s)!.text)));
  return list;
}
