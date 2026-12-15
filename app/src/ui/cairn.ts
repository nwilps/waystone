/**
 * The cairn (ADR-0016), one picture wherever a cairn appears (Noah,
 * 2026-12-14, fourth round): four flat stones on a flat-bottomed boulder,
 * each stone big enough that its shape shows, smaller toward the top, each a
 * little off the one below. Flat rocks with blunt, angular faces, never
 * pointed ends, and a few faint lines where one face turns into the next. A
 * line drawing in one ink with no fill, its lines heavy and a little
 * unsteady, drawn by hand (ui/sketch.ts), at the scenes' stroke.
 *
 * Large on the screen that explains the Cairn and at the onboarding's
 * halfway point (`cairnScene`); small at a meeting's opening and end
 * (`cairn`), where the stones the meeting lays, from the top, are in the
 * accent.
 */
import { sketch, seeded, type Point } from "./sketch.ts";

/** The boulder, on a 200 by 200 field: flat underneath, on the ground, its sides and top in a few broad faces. */
const BOULDER: readonly Point[] = [
  [30, 190], [26, 176], [30, 160], [44, 147], [70, 140], [104, 138], [138, 140], [160, 148], [172, 162], [174, 178], [170, 190],
];
const BOULDER_TOP = 139;
/** Where the boulder's faces meet, faint. */
const BOULDER_FACETS: readonly (readonly Point[])[] = [
  [[44, 148], [52, 166], [50, 186]],
  [[138, 141], [144, 160], [156, 172]],
];
/** The ground it rests on, a little past it either side. */
const GROUND: readonly Point[] = [[6, 191], [70, 192], [140, 190], [194, 191]];

/** Bottom to top: each stone's width, height, and how far its middle sits from the field's. */
const STONES: readonly (readonly [width: number, height: number, offset: number])[] = [
  [108, 30, -4],
  [88, 27, 7],
  [70, 25, -3],
  [48, 22, 4],
];

type Stone = { readonly outline: Point[]; readonly facets: Point[][] };

/**
 * One stone: a flat rock, much wider than tall, in a few straight faces. Its
 * ends are blunt, a short steep face between two corners, never a point; its
 * top is a little tilted and breaks once at a ridge where two faces meet. A
 * faint line or two inside shows where one face turns into another.
 */
function stone(middle: number, bottom: number, width: number, height: number, index: number, random: () => number): Stone {
  const left = middle - width / 2;
  const right = middle + width / 2;
  const top = bottom - height;
  const nudge = (by: number) => (random() - 0.5) * by;
  const tilt = (random() - 0.5) * 4;
  const tilted = ([x, y]: Point): Point => [x, y + (tilt * (x - middle)) / (width / 2)];
  const ridge = middle + width * (0.12 + random() * 0.14) * (index % 2 === 0 ? -1 : 1);
  const rightLow: Point = [right + nudge(2), bottom - height * (0.25 + random() * 0.1)];
  const rightHigh: Point = [right - width * (0.04 + random() * 0.04), bottom - height * (0.72 + random() * 0.1)];
  const leftHigh: Point = [left + width * (0.04 + random() * 0.04), bottom - height * (0.7 + random() * 0.1)];
  const leftLow: Point = [left + nudge(2), bottom - height * (0.28 + random() * 0.1)];
  const outline: Point[] = [
    [left + width * (0.08 + random() * 0.04), bottom],
    [right - width * (0.08 + random() * 0.04), bottom],
    rightLow,
    rightHigh,
    [right - width * (0.2 + random() * 0.06), top + nudge(1.5)],
    [ridge, top - 2],
    [left + width * (0.2 + random() * 0.06), top + 1 + nudge(1.5)],
    leftHigh,
    leftLow,
  ];
  // From the ridge, a face falling away to one side; on the wider stones, an end's face turning under.
  const side = index % 2 === 0 ? 1 : -1;
  const facets: Point[][] = [[[ridge, top + 3], [ridge + side * width * 0.1, top + height * 0.6]]];
  if (width > 60) facets.push(side > 0 ? [[leftHigh[0] + width * 0.08, leftHigh[1] + 2], [leftLow[0] + width * 0.1, leftLow[1] + 2]] : [[rightHigh[0] - width * 0.08, rightHigh[1] + 2], [rightLow[0] - width * 0.1, rightLow[1] + 2]]);
  return { outline: outline.map(tilted), facets: facets.map((f) => f.map(tilted)) };
}

/** One line of the picture; a facet is drawn fainter, and `stone` counts from the top. */
type Line = { readonly d: string; readonly facet?: boolean; readonly stone?: number };

/** The picture's lines, worked out once: the ground, the boulder, then each stone resting on the one below. */
const LINES: readonly Line[] = (() => {
  const random = seeded(11);
  const lines: Line[] = [
    { d: sketch(GROUND, { wobble: 0.8, step: 16, seed: 2 }) },
    { d: sketch(BOULDER, { closed: true, wobble: 1, step: 10, seed: 3 }) },
    ...BOULDER_FACETS.map((f, i) => ({ d: sketch(f, { wobble: 0.6, step: 8, seed: 4 + i }), facet: true })),
  ];
  let bottom = BOULDER_TOP;
  STONES.forEach(([width, height, offset], i) => {
    const s = stone(100 + offset, bottom, width, height, i, random);
    const fromTop = STONES.length - 1 - i;
    lines.push({ d: sketch(s.outline, { closed: true, wobble: 0.45, step: 9, seed: 20 + i }), stone: fromTop });
    s.facets.forEach((f, k) => lines.push({ d: sketch(f, { wobble: 0.4, step: 6, seed: 40 + i * 2 + k }), facet: true, stone: fromTop }));
    // The next rests on this one's top.
    bottom -= height;
  });
  return lines;
})();

const SVG = "http://www.w3.org/2000/svg";

/** The drawing, its class saying how large; with `laid`, that many stones from the top are the ones laid now. */
function drawing(className: string, laid = 0): SVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 25 200 171");
  svg.setAttribute("aria-hidden", "true");
  for (const line of LINES) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", line.d);
    const classes = [line.facet ? "cairn-facet" : "", line.stone !== undefined && line.stone < laid ? "cairn-laid" : ""].filter(Boolean);
    if (classes.length) path.setAttribute("class", classes.join(" "));
    svg.append(path);
  }
  return svg;
}

/** The Cairn's picture, large: on the screen that explains it and at the halfway point. */
export function cairnScene(): SVGElement {
  return drawing("cairn-scene");
}

/** The same picture, small, at a meeting's opening and end: the `laid` stones from the top in the accent. */
export function cairn(laid: number): SVGElement {
  return drawing("cairn-scene cairn-small", laid);
}
