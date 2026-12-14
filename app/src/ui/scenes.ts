/**
 * The three marks' small pictures, a set (Noah, 2026-12-14; first try): at
 * the foot of the vision's screen the far horizon with the sun on it, at the
 * 10-year mark a mountain range, at the 5-year mark a ridge just ahead. Each
 * nearer than the last, and in each a path leading to it. Drawn as plain
 * lines, like the Lucide icons and the cairn, in the theme's own colours
 * (`.scene` in app.css), so they sit right in light and dark.
 */
import type { Mark } from "../logic/trajectory.ts";

/** Each scene's lines; a `far` one is drawn fainter. On a 640 by 160 field. */
const SCENES: Readonly<Record<Mark, readonly { d: string; far?: boolean }[]>> = {
  vision: [
    { d: "M20 110 H620" },
    { d: "M398 110 A22 22 0 0 1 442 110" },
    { d: "M448 100 L458 96 M437 85 L443 77 M420 80 V70 M403 85 L397 77 M392 100 L382 96" },
    { d: "M40 110 Q120 100 200 110 M480 110 Q560 102 610 110", far: true },
    { d: "M290 160 L326 112 M370 160 L334 112", far: true },
  ],
  "ten-year": [
    { d: "M20 130 H620" },
    { d: "M40 130 L120 70 L170 100 L250 40 L320 105 L380 60 L450 115 L520 75 L600 130" },
    { d: "M231 54 L241 60 L250 53 L258 60 L265 54 M368 69 L375 74 L382 68 L389 73" },
    { d: "M290 160 L314 130 M350 160 L326 130", far: true },
  ],
  "five-year": [
    { d: "M20 140 C120 140 170 72 280 64 C380 56 450 100 620 96" },
    { d: "M200 98 l6 -8 M232 82 l5 -7 M420 72 l6 -7 M470 84 l5 -6" },
    { d: "M250 160 C276 130 292 100 296 66 M350 160 C334 130 318 100 310 65", far: true },
    { d: "M480 44 H620 M20 52 H110", far: true },
  ],
};

const SVG = "http://www.w3.org/2000/svg";

export function markScene(kind: Mark): SVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", `scene scene-${kind}`);
  svg.setAttribute("viewBox", "0 0 640 160");
  svg.setAttribute("preserveAspectRatio", "xMidYMax meet");
  svg.setAttribute("aria-hidden", "true");
  for (const line of SCENES[kind]) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", line.d);
    if (line.far) path.setAttribute("class", "scene-far");
    svg.append(path);
  }
  return svg;
}
