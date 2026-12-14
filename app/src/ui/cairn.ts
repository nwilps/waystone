/**
 * The cairn (ADR-0016): a stack of stones, one laid by each meeting, for now
 * drawn with Lucide's stone icon. Stones not yet laid show faintly above the
 * ones that are, largest at the bottom.
 */
import { Stone } from "lucide";
import { h, icon } from "./dom.ts";

const SIZES = ["small", "medium", "large"] as const;

export function cairn(laid: number): HTMLElement {
  return h(
    "div",
    { class: "cairn", "aria-hidden": "true" },
    SIZES.map((size, i) => icon(Stone, `stone stone-${size} ${SIZES.length - i <= laid ? "stone-laid" : "stone-to-come"}`)),
  );
}

/**
 * The Cairn's own picture (Noah, 2026-12-14, third round, from a photograph):
 * nine flat slabs stacked tall and narrow on a wide, flat boulder, each much
 * wider than tall, with rough, slightly angular edges, smaller toward the
 * top, each a little off the one below, so the stack sways gently as it
 * rises. A line drawing in one ink with no fill (`.cairn-scene`), its lines
 * heavy and a little unsteady, drawn by hand (ui/sketch.ts). On the screen
 * that explains the Cairn, and at the onboarding's halfway point.
 */
import { sketch, seeded, type Point } from "./sketch.ts";

/** The boulder, on a 200 by 340 field; it runs to the field's foot. */
const BOULDER: readonly Point[] = [
  [18, 338], [20, 322], [28, 308], [44, 299], [70, 294], [102, 292], [134, 293], [158, 297], [172, 306], [180, 320], [182, 338],
];
const BOULDER_TOP = 293;

/** Bottom to top: each slab's width, height, and how far its middle sits from the field's. */
const SLABS: readonly (readonly [width: number, height: number, offset: number])[] = [
  [82, 15, -2],
  [74, 13, 4],
  [72, 14, 0],
  [66, 12, -5],
  [62, 13, -2],
  [57, 12, 3],
  [51, 12, 6],
  [45, 11, 3],
  [35, 10, 0],
];

/** One slab: a flat stone, its corners cut at rough angles, rounder underneath, its top a little tilted. */
function slab(middle: number, bottom: number, width: number, height: number, random: () => number): Point[] {
  const left = middle - width / 2;
  const right = middle + width / 2;
  const top = bottom - height;
  const under = () => width * (0.08 + random() * 0.08);
  const over = () => 4 + random() * 6;
  const nudge = (by: number) => (random() - 0.5) * by;
  const tilt = (random() - 0.5) * 4;
  const tilted = ([x, y]: Point): Point => [x, y + (tilt * (x - middle)) / (width / 2)];
  const points: Point[] = [
    [left + under(), bottom + nudge(1)],
    [middle - width / 5, bottom + 0.8 + nudge(1)],
    [middle + width / 4, bottom + 0.4 + nudge(1)],
    [right - under(), bottom + nudge(1)],
    [right + nudge(3), bottom - height * (0.4 + random() * 0.2)],
    [right - over(), top + nudge(2)],
    [middle + width / 5, top - 0.8 + nudge(2)],
    [middle - width / 4, top - 0.4 + nudge(2)],
    [left + over(), top + nudge(2)],
    [left + nudge(3), bottom - height * (0.45 + random() * 0.2)],
  ];
  return points.map(tilted);
}

/** The picture's lines, worked out once: the boulder, then each slab resting on the one below. */
const LINES: readonly string[] = (() => {
  const random = seeded(5);
  const lines = [sketch(BOULDER, { wobble: 1.4, step: 12, seed: 3 })];
  let bottom = BOULDER_TOP;
  SLABS.forEach(([width, height, offset], i) => {
    lines.push(sketch(slab(100 + offset, bottom, width, height, random), { closed: true, wobble: 0.6, step: 8, seed: 20 + i }));
    // The next rests on this one's top.
    bottom -= height;
  });
  return lines;
})();

const SVG = "http://www.w3.org/2000/svg";

export function cairnScene(): SVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "cairn-scene");
  svg.setAttribute("viewBox", "12 172 176 170");
  svg.setAttribute("aria-hidden", "true");
  for (const d of LINES) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}
