/**
 * Felt scores (ADR-0010, ADR-0023): set by feel on the hundred-bar gauge, kept as drafts
 * while the meeting goes on, and set for good only at one moment: the first
 * stone at the onboarding, the calm screen before the reveal at a meeting.
 * Here: the words for a score, the drafts' keys, and which drafts to
 * commit. Pure: no DOM.
 */
import type { Draft, FeltScope, FeltScore, FeltToCommit } from "../data/types.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/shared.txt");

export const FELT = {
  /** A score's word, by where it sits: each up to and including its number. */
  words: [
    { upTo: 19, get word() { return t("felt-slider.word-rough"); } },
    { upTo: 39, get word() { return t("felt-slider.word-mixed"); } },
    { upTo: 59, get word() { return t("felt-slider.word-steady"); } },
    { upTo: 79, get word() { return t("felt-slider.word-good"); } },
    { upTo: 100, get word() { return t("felt-slider.word-bright"); } },
  ],
} as const;

export function feltWord(score: number): string {
  return FELT.words.find((w) => score <= w.upTo)?.word ?? FELT.words.at(-1)!.word;
}

const clamp = (n: number) => Math.min(100, Math.max(0, n));

/** A felt score not set for good yet. */
export interface FeltDraft {
  readonly score: number;
  readonly note: string | null;
}

/** The prefix of every felt draft of a meeting. */
export const feltPrefix = (meetingId: string) => `felt:${meetingId}:`;

/** The draft key for one felt score: the overall one, an area's or a goal's. */
export const feltKey = (meetingId: string, scope: FeltScope, id: string | null = null) => `${feltPrefix(meetingId)}${scope}${id ? `:${id}` : ""}`;

export function feltDraftText(draft: FeltDraft): string {
  return JSON.stringify(draft);
}

/** A draft's text read back; nothing if it doesn't hold a score. */
export function readFeltDraft(text: string | null | undefined): FeltDraft | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as { score?: unknown; note?: unknown };
    if (typeof value.score !== "number" || !Number.isFinite(value.score)) return null;
    return { score: clamp(Math.round(value.score)), note: typeof value.note === "string" && value.note.trim() ? value.note : null };
  } catch {
    return null;
  }
}

/**
 * What to set for good from a meeting's drafts: every draft for the overall
 * score, for an area still in `areas` or a goal still in `goals`, unless that
 * one is set already.
 */
export function feltToCommit(
  meetingId: string,
  drafts: readonly Draft[],
  existing: readonly Pick<FeltScore, "scope" | "categoryId" | "goalId">[],
  keep: { readonly areas: ReadonlySet<string>; readonly goals: ReadonlySet<string> },
): FeltToCommit[] {
  const prefix = feltPrefix(meetingId);
  const set = (scope: FeltScope, id: string | null) =>
    existing.some((f) => f.scope === scope && (scope === "overall" || f.categoryId === id || f.goalId === id));
  const out: FeltToCommit[] = [];
  for (const d of drafts) {
    if (!d.key.startsWith(prefix)) continue;
    const [scope, id = null] = d.key.slice(prefix.length).split(":") as [FeltScope, string?];
    const draft = readFeltDraft(d.text);
    if (!draft || set(scope, id)) continue;
    if (scope === "overall") out.push({ scope, score: draft.score, note: draft.note });
    else if (scope === "category" && id && keep.areas.has(id)) out.push({ scope, categoryId: id, score: draft.score, note: draft.note });
    else if (scope === "goal" && id && keep.goals.has(id)) out.push({ scope, goalId: id, score: draft.score, note: draft.note });
  }
  return out;
}
