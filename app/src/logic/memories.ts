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
  /** The quiet count of what's left shows from this length on. */
  countFrom: 200,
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

/** The quiet count near the end of a sentence's room, or nothing before it. */
export function memoryCount(length: number): string | null {
  if (length < MEMORY.countFrom) return null;
  const left = Math.max(0, MEMORY.maxLength - length);
  if (left === 0) return t("memory.count-full");
  return left === 1 ? t("memory.count-one", { left }) : t("memory.count-many", { left });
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

/**
 * The dashboard's memory of the day: chosen by the date, so it stays the same
 * all day; `another` steps on to the next one ("another", the quiet arrow).
 * Only memories allowed on the dashboard; none, when there are none.
 */
export function memoryOfTheDay<M extends Pick<Memory, "id" | "onDashboard">>(memories: readonly M[], day: string, another = 0): M | null {
  const shown = memories.filter((m) => m.onDashboard).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (shown.length === 0) return null;
  return shown[(dayHash(day) + another) % shown.length]!;
}
