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

/** The boulder, on a 200 by 340 field: wide and flat, resting on the ground. */
const BOULDER: readonly Point[] = [
  [12, 330], [14, 320], [22, 309], [38, 301], [62, 296], [96, 294], [128, 294], [154, 297], [172, 305], [183, 316], [188, 330],
];
const BOULDER_TOP = 295;
/** The ground it rests on, a little past it either side. */
const GROUND: readonly Point[] = [[2, 331], [60, 332], [140, 330], [198, 331]];

/** Bottom to top: each slab's width, height, and how far its middle sits from the field's. */
const SLABS: readonly (readonly [width: number, height: number, offset: number])[] = [
  [80, 14, -3],
  [70, 11, 2],
  [74, 15, 4],
  [62, 10, 1],
  [64, 13, -3],
  [54, 11, -5],
  [50, 12, -2],
  [42, 10, 2],
  [32, 11, 1],
];

/**
 * One slab: a flat stone with rough, slightly angular corners, cut at
 * different heights on either side; its underside a little rounder, its top
 * a little tilted.
 */
function slab(middle: number, bottom: number, width: number, height: number, random: () => number): Point[] {
  const left = middle - width / 2;
  const right = middle + width / 2;
  const top = bottom - height;
  const nudge = (by: number) => (random() - 0.5) * by;
  const tilt = (random() - 0.5) * 3;
  const tilted = ([x, y]: Point): Point => [x, y + (tilt * (x - middle)) / (width / 2)];
  const points: Point[] = [
    [left + width * (0.06 + random() * 0.08), bottom],
    [middle - width * 0.15, bottom + 1 + nudge(1)],
    [middle + width * 0.2, bottom + 0.6 + nudge(1)],
    [right - width * (0.05 + random() * 0.08), bottom],
    [right + nudge(2), bottom - height * (0.35 + random() * 0.25)],
    [right - width * (0.04 + random() * 0.1), top + nudge(1.5)],
    [middle + width * (0.1 + random() * 0.1), top - 0.6 + nudge(1.5)],
    [middle - width * (0.15 + random() * 0.1), top + nudge(1.5)],
    [left + width * (0.03 + random() * 0.1), top + height * (0.1 + random() * 0.15)],
    [left + nudge(2), bottom - height * (0.4 + random() * 0.25)],
  ];
  return points.map(tilted);
}

/** The picture's lines, worked out once: the ground, the boulder, then each slab resting on the one below. */
const LINES: readonly string[] = (() => {
  const random = seeded(7);
  const lines = [sketch(GROUND, { wobble: 0.8, step: 16, seed: 2 }), sketch(BOULDER, { wobble: 1.2, step: 12, seed: 3 })];
  let bottom = BOULDER_TOP;
  SLABS.forEach(([width, height, offset], i) => {
    lines.push(sketch(slab(100 + offset, bottom, width, height, random), { closed: true, wobble: 0.5, step: 5, seed: 20 + i }));
    // The next rests on this one's top.
    bottom -= height;
  });
  return lines;
})();

const SVG = "http://www.w3.org/2000/svg";

export function cairnScene(): SVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "cairn-scene");
  svg.setAttribute("viewBox", "0 176 200 160");
  svg.setAttribute("aria-hidden", "true");
  for (const d of LINES) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}
