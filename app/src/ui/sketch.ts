/**
 * Hand-drawn lines for Waystone's pictures (Noah, 2026-12-14, third round):
 * the Cairn and the marks' scenes. A shape is given by a few points; the
 * line drawn through them wanders a little to either side, smoothly, as a
 * hand's does, and the same seed always draws the same line. No DOM: only
 * the `d` of an SVG path.
 */

export type Point = readonly [number, number];

/** A small seeded random source (mulberry32): the same seed, the same numbers. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Hand {
  /** How far the line strays to either side, in the drawing's units. */
  readonly wobble?: number;
  /** How long a stretch of line runs between new points. */
  readonly step?: number;
  /** Joined back to its start. */
  readonly closed?: boolean;
  readonly seed?: number;
}

const round = (n: number) => Math.round(n * 10) / 10;

/** The points along a line, at most `step` apart, with the given corners kept among them. */
function densify(points: readonly Point[], step: number, closed: boolean): Point[] {
  const out: Point[] = [];
  const ends = closed ? [...points, points[0]!] : points;
  for (let i = 0; i < ends.length - 1; i++) {
    const [x0, y0] = ends[i]!;
    const [x1, y1] = ends[i + 1]!;
    const pieces = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 0; k < pieces; k++) out.push([x0 + ((x1 - x0) * k) / pieces, y0 + ((y1 - y0) * k) / pieces]);
  }
  if (!closed) out.push(ends.at(-1)!);
  return out;
}

/** A path through `points`, drawn by hand: smooth, wandering a little, never quite straight. */
export function sketch(points: readonly Point[], hand: Hand = {}): string {
  const { wobble = 1.2, step = 14, closed = false, seed = 1 } = hand;
  const random = seeded(seed);
  const dense = densify(points, step, closed);
  // Two slow waves of different lengths, so the wandering never repeats plainly.
  const waves = [0, 1].map(() => ({ phase: random() * Math.PI * 2, length: step * (3 + random() * 4) }));
  let along = 0;
  const moved = dense.map((p, i): Point => {
    const prev = dense[i - 1] ?? (closed ? dense.at(-1)! : p);
    const next = dense[i + 1] ?? (closed ? dense[0]! : p);
    along += i === 0 ? 0 : Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const length = Math.hypot(dx, dy) || 1;
    const sway = waves.reduce((sum, w) => sum + Math.sin(along / w.length * Math.PI * 2 + w.phase), 0) / 2;
    // An open line's two ends stay where they were put, so lines still meet.
    const end = !closed && (i === 0 || i === dense.length - 1);
    const by = end ? 0 : wobble * (sway + (random() - 0.5) * 0.35);
    return [p[0] + (-dy / length) * by, p[1] + (dx / length) * by];
  });
  return smooth(moved, closed);
}

/** Catmull-Rom through the points, as cubic Béziers. */
function smooth(points: readonly Point[], closed: boolean): string {
  const n = points.length;
  const at = (i: number) => (closed ? points[(i + n) % n]! : points[Math.min(n - 1, Math.max(0, i))]!);
  let d = `M${round(points[0]![0])} ${round(points[0]![1])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1: Point = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Point = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${round(c1[0])} ${round(c1[1])} ${round(c2[0])} ${round(c2[1])} ${round(p2[0])} ${round(p2[1])}`;
  }
  return closed ? `${d}Z` : d;
}

/**
 * A path winding away toward the horizon: its two edges, from `near` (the
 * foot of the picture, `width` across) to `far` (`farWidth` across), bending
 * one way and then the other on the way.
 */
export function windingPath(near: Point, far: Point, width: number, farWidth: number, bend: number, hand: Hand = {}): [string, string] {
  const steps = 14;
  const edge = (side: -1 | 1) =>
    Array.from({ length: steps + 1 }, (_, i): Point => {
      const t = i / steps;
      // Nearer, the path takes up more room, and its bends are wider.
      const ease = 1 - (1 - t) * (1 - t);
      const y = near[1] + (far[1] - near[1]) * ease;
      const centre = near[0] + (far[0] - near[0]) * t + bend * Math.sin(t * Math.PI * 1.6) * (1 - t * 0.7);
      const w = width + (farWidth - width) * ease;
      return [centre + (side * w) / 2, y];
    });
  const seed = hand.seed ?? 1;
  return [sketch(edge(-1), { ...hand, seed }), sketch(edge(1), { ...hand, seed: seed + 1 })];
}
