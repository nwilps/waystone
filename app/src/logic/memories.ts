/**
 * Memories (ADR-0024): one moment in one sentence, gathered by memory prompts
 * at random spots in every meeting, and added from the dashboard any time.
 * Where a meeting's prompts fall and what each one nudges toward is drawn
 * once, when the meeting starts, and kept, so a break doesn't move them. The
 * dashboard shows one memory a day, chosen by the date. Pure: no DOM, and the
 * random source is passed in.
 */
import type { Memory, MemorySpot, NewMemorySpot } from "../data/types.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/shared.txt");

/** Every number that shapes the memory prompts, to tune. */
export const MEMORY = {
  /** One sentence: the longest a memory can be. */
  maxLength: 240,
  /** Every meeting has at least this many prompts, if it has that many questions. */
  least: 3,
  /** Each other spot then has this chance of a prompt too… */
  chance: 0.2,
  /** …up to this many in all. */
  most: 5,
} as const;

/** Fisher–Yates, with the random source given. */
function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Where a meeting's memory prompts fall: after which of its `questions`
 * (counting from 0), never before the first. At least `MEMORY.least` of
 * them, more by chance, each with its own nudge.
 */
export function drawMemorySpots(questions: number, nudges: readonly string[], random: () => number = Math.random): NewMemorySpot[] {
  if (questions <= 0) return [];
  const order = shuffle(Array.from({ length: questions }, (_, i) => i), random);
  const least = Math.min(MEMORY.least, questions);
  const picked = order.slice(0, least);
  for (const position of order.slice(least)) {
    if (picked.length >= MEMORY.most) break;
    if (random() < MEMORY.chance) picked.push(position);
  }
  const words = shuffle(nudges, random);
  return picked
    .sort((a, b) => a - b)
    .map((position, i) => ({ position, nudge: words.length === 0 ? "" : words[i % words.length]! }));
}

/**
 * The saved prompts as they fit the meeting now. A prompt past the last
 * question (the faith preference changed, and with it the questions) moves to
 * after the last one; two in one place keep the first.
 */
export function spotsFor(saved: readonly MemorySpot[], questions: number): MemorySpot[] {
  if (questions <= 0) return [];
  const out: MemorySpot[] = [];
  for (const spot of [...saved].sort((a, b) => a.position - b.position)) {
    const position = Math.min(spot.position, questions - 1);
    if (!out.some((s) => s.position === position)) out.push(position === spot.position ? spot : { ...spot, position });
  }
  return out;
}

/** "Perhaps a small one." */
export const nudgeWords = (nudge: string) => (nudge.trim() ? t("memory.perhaps", { nudge: nudge.trim().replace(/[.!]$/, "") }) : "");

/** A memory as it is kept: one line, no longer than a sentence. Corrected quietly. */
export function memoryText(text: string): string {
  return text.split(/\s+/).filter(Boolean).join(" ").slice(0, MEMORY.maxLength);
}

/** The dim count in a memory field's corner: what is written against the limit, "42/240". */
export function memoryCount(length: number): string {
  return t("memory.count", { count: Math.min(length, MEMORY.maxLength), limit: MEMORY.maxLength });
}

/** A year typed for a memory, corrected quietly into a sensible one. */
export function memoryYear(typed: string, fallback: number): number {
  const n = Math.round(Number(typed));
  if (!Number.isFinite(n) || n < 1900) return fallback;
  return Math.min(n, fallback + 1);
}

/** A small, steady hash of a day, so the memory of the day doesn't simply step along. */
function dayHash(day: string): number {
  let hash = 2166136261;
  for (const c of day) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  return hash;
}

/** Every memory still shown anywhere: all but the ones retired in Settings (ADR-0038). */
export const shownMemories = <M extends Pick<Memory, "retired">>(memories: readonly M[]): M[] => memories.filter((m) => !m.retired);

/** The memories the memory of the day is drawn from: shown, and not kept out of it in Settings (ADR-0038). */
export const inTheRotation = <M extends Pick<Memory, "retired" | "onDashboard">>(memories: readonly M[]): M[] => shownMemories(memories).filter((m) => m.onDashboard);

/** Memories by the year they belong to, the newest year first, each year's in the order given. */
export function byYear<M extends Pick<Memory, "year">>(memories: readonly M[]): { year: number; memories: M[] }[] {
  const years = [...new Set(memories.map((m) => m.year))].sort((a, b) => b - a);
  return years.map((year) => ({ year, memories: memories.filter((m) => m.year === year) }));
}

/**
 * The dashboard's memory of the day, from `memories` (`inTheRotation`):
 * chosen by the date, so it stays the same all day, with no skipping; none,
 * when there are none.
 */
export function memoryOfTheDay<M extends Pick<Memory, "id">>(memories: readonly M[], day: string): M | null {
  const shown = [...memories].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (shown.length === 0) return null;
  return shown[dayHash(day) % shown.length]!;
}
