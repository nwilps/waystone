/**
 * Drawing a meeting's random questions from its type's pool (ADR-0004,
 * ADR-0016): questions asked at the last few meetings of the same type are
 * left out, so repeats stay rare, and the draw spreads across buckets. The
 * draw is saved when the meeting starts, so this runs once per meeting.
 * Pure: the random source is passed in.
 */
import type { Prompt } from "./content.ts";

/** How many questions each meeting draws, and how far back repeats are avoided. Tunable. */
export const DRAW = {
  count: { quarterly: 3, yearly: 5 },
  /** A question asked at any of the last this-many meetings of the same type is not drawn again, while others remain. */
  avoidMeetings: 4,
} as const;

/** A question drawn before, at which meeting and when. */
export interface PastDraw {
  readonly meetingId: string;
  readonly prompt: string;
  readonly drawnAt: string;
}

/** Fisher–Yates, with the random source given. */
function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** What the draw needs of a question: its bucket and words. Tags are filtered before (ADR-0021). */
type Drawable = Pick<Prompt, "bucket" | "text">;

/** Takes `count` from `items` in order, one per bucket first, then any. */
function spread<P extends Drawable>(items: readonly P[], count: number): P[] {
  const picked: P[] = [];
  const buckets = new Set<string>();
  for (const item of items) {
    if (picked.length === count) break;
    if (!buckets.has(item.bucket)) {
      picked.push(item);
      buckets.add(item.bucket);
    }
  }
  for (const item of items) {
    if (picked.length === count) break;
    if (!picked.includes(item)) picked.push(item);
  }
  return picked;
}

export function drawQuestions<P extends Drawable>(
  pool: readonly P[],
  past: readonly PastDraw[],
  count: number,
  random: () => number = Math.random,
  avoidMeetings: number = DRAW.avoidMeetings,
): P[] {
  const unique = pool.filter((p, i) => pool.findIndex((q) => q.text === p.text) === i);
  const lastDrawn = new Map<string, string>();
  const meetingLast = new Map<string, string>();
  for (const d of past) {
    if ((lastDrawn.get(d.prompt) ?? "") < d.drawnAt) lastDrawn.set(d.prompt, d.drawnAt);
    if ((meetingLast.get(d.meetingId) ?? "") < d.drawnAt) meetingLast.set(d.meetingId, d.drawnAt);
  }
  const recentMeetings = new Set(
    [...meetingLast.entries()]
      .sort((a, b) => (a[1] < b[1] ? 1 : -1))
      .slice(0, avoidMeetings)
      .map(([id]) => id),
  );
  const recent = new Set(past.filter((d) => recentMeetings.has(d.meetingId)).map((d) => d.prompt));
  const fresh = shuffle(
    unique.filter((p) => !recent.has(p.text)),
    random,
  );
  // Never-asked questions before ones asked longer ago.
  fresh.sort((a, b) => Number(lastDrawn.has(a.text)) - Number(lastDrawn.has(b.text)));
  const picked = spread(fresh, count);
  if (picked.length < count) {
    // The pool is too small to avoid every recent question: reuse the ones asked longest ago.
    const stale = unique
      .filter((p) => recent.has(p.text))
      .sort((a, b) => (lastDrawn.get(a.text)! < lastDrawn.get(b.text)! ? -1 : 1));
    picked.push(...stale.slice(0, count - picked.length));
  }
  return picked;
}

/**
 * The fields a drawn screen shows (ADR-0026): `count` of its candidates,
 * chosen at random and kept in the content's own order. Drawn once, when the
 * screen is first needed, and saved like the question draw.
 */
export function drawFields(candidates: readonly string[], count: number, random: () => number = Math.random): string[] {
  const picked = new Set(shuffle([...new Set(candidates)], random).slice(0, count));
  return candidates.filter((c, i) => picked.has(c) && candidates.indexOf(c) === i);
}
