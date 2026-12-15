/**
 * The three marks' pictures, a set (Noah, 2026-12-14; redrawn in the third
 * round, and the fourth): at the foot of the vision's screen the far horizon
 * as seen from very high up, the earth's curve plain, a small sun half risen
 * over it, and silence; at the 10-year mark a range of real mountains, each
 * slope its own; at the 5-year mark rolling hills, a few further off and one
 * close by that you will climb, kept low to match the others. Each nearer than the last, and in each a path
 * winding toward it. Drawn by hand (ui/sketch.ts) in heavy, unsteady lines of
 * one ink (`.scene` in app.css), as wide as the card, so they sit right in
 * light and dark.
 */
import type { Mark } from "../logic/trajectory.ts";
import { seeded, sketch, windingPath, type Point } from "./sketch.ts";

/** A line of a picture; a `far` one is drawn fainter. On a 640 by 240 field. */
type Line = { readonly d: string; readonly far?: boolean };

/** A sun's rim above the horizon, a little uneven, from left to right. */
function sunRim(centre: Point, radius: number, seed: number): Point[] {
  const random = seeded(seed);
  return Array.from({ length: 13 }, (_, i): Point => {
    const angle = Math.PI + (Math.PI * i) / 12;
    const r = radius + (random() - 0.5) * radius * 0.08;
    return [centre[0] + Math.cos(angle) * r, Math.min(centre[1], centre[1] + Math.sin(angle) * r)];
  });
}

/** The sun's rays: short strokes of uneven lengths, each bending a touch, in proportion to the sun. */
function rays(centre: Point, radius: number, seed: number): Line[] {
  const random = seeded(seed);
  return Array.from({ length: 7 }, (_, i): Line => {
    const angle = Math.PI + (Math.PI * (i + 0.5)) / 7 + (random() - 0.5) * 0.12;
    const from = radius * (1.45 + random() * 0.15);
    const to = from + radius * (0.55 + random() * 0.35);
    const at = (r: number, bend: number): Point => [centre[0] + Math.cos(angle + bend) * r, centre[1] + Math.sin(angle + bend) * r];
    return { d: sketch([at(from, 0), at((from + to) / 2, 0.02), at(to, -0.01)], { wobble: 0.3, step: 4, seed: seed + i }) };
  });
}

/**
 * The earth's curve as seen from very high up: a circle so large that only
 * its top shows, its highest point at `top` in the middle of the field.
 */
const EARTH = { middle: 320, top: 118, radius: 680 };
const onCurve = (x: number, above = 0): Point => {
  const dx = x - EARTH.middle;
  return [x, EARTH.top + EARTH.radius - Math.sqrt(EARTH.radius * EARTH.radius - dx * dx) - above];
};
const curve = (above: number, from = 10, to = 630): Point[] => Array.from({ length: 13 }, (_, i) => onCurve(from + ((to - from) * i) / 12, above));

const vision = (): Line[] => {
  // A small sun, half risen over the curve, for the size of everything under it.
  const sun = onCurve(452);
  const [left, right] = windingPath([292, 246], onCurve(334), 150, 4, 64, { wobble: 1.6, step: 16, seed: 41 });
  return [
    // The horizon: the earth's curve, plain to see.
    { d: sketch(curve(0), { wobble: 1.2, step: 22, seed: 11 }) },
    // The thin air over it, a faint line following the curve, open where the sun comes through.
    { d: sketch(curve(12, 10, 418), { wobble: 0.8, step: 24, seed: 17 }), far: true },
    { d: sketch(curve(12, 488, 630), { wobble: 0.8, step: 24, seed: 18 }), far: true },
    { d: sketch(sunRim(sun, 13, 5), { wobble: 0.5, step: 5, seed: 12 }) },
    ...rays(sun, 13, 30),
    { d: left },
    { d: right },
  ];
};

/** The range's points, drawn on a taller field, brought down to sit on a ground at 184. */
const onGround = (points: readonly Point[]): Point[] => points.map(([x, y]) => [x, 26 + ((y - 44) * (184 - 26)) / (202 - 44)]);

const tenYear = (): Line[] => {
  const [left, right] = windingPath([300, 246], [336, 186], 170, 8, 58, { wobble: 1.6, step: 12, seed: 51 });
  return [
    // The ground, rising and falling a little.
    { d: sketch([[14, 186], [110, 181], [210, 187], [320, 182], [430, 187], [530, 181], [626, 185]], { wobble: 1.6, step: 20, seed: 21 }) },
    // The range: long and short slopes, shoulders, two high peaks.
    {
      d: sketch(
        onGround([
          [22, 202], [58, 168], [80, 172], [122, 120], [140, 128], [166, 102], [196, 134], [224, 98], [256, 44], [272, 58], [290, 50],
          [330, 112], [350, 102], [382, 72], [404, 88], [440, 140], [468, 124], [510, 92], [532, 106], [574, 152], [618, 202],
        ]),
        { wobble: 1.8, step: 14, seed: 22 },
      ),
    },
    // Snow on the two high peaks.
    { d: sketch(onGround([[238, 72], [250, 80], [261, 70], [274, 81], [288, 70], [302, 78]]), { wobble: 0.8, step: 8, seed: 23 }) },
    { d: sketch(onGround([[367, 87], [377, 95], [387, 86], [398, 93]]), { wobble: 0.6, step: 7, seed: 24 }) },
    // A few lines down the slopes, and the path.
    { d: sketch(onGround([[158, 112], [150, 134]]), { wobble: 0.6, step: 8, seed: 25 }), far: true },
    { d: sketch(onGround([[300, 66], [314, 102], [318, 126]]), { wobble: 0.8, step: 10, seed: 26 }), far: true },
    { d: sketch(onGround([[500, 104], [494, 130]]), { wobble: 0.6, step: 8, seed: 27 }), far: true },
    { d: left },
    { d: right },
  ];
};

/** A tuft of grass: three blades. */
const tuft = ([x, y]: Point, seed: number): Line => ({ d: sketch([[x - 7, y], [x - 4, y - 9], [x, y], [x + 2, y - 11], [x + 5, y], [x + 8, y - 7]], { wobble: 0.3, step: 4, seed }) });

/**
 * A line squashed toward the foot of the field, `by` of its height kept: every
 * point of a path's `d` (all absolute, so the curve stays the same curve).
 */
function squashed(line: Line, by: number): Line {
  let n = 0;
  const d = line.d.replace(/-?[\d.]+/g, (value) => (n++ % 2 === 0 ? value : String(Math.round((240 - (240 - Number(value)) * by) * 10) / 10)));
  return { ...line, d };
}

/** The 5-year mark's hills, kept lower so the picture sits the same size as the other two (Noah, fourth round). */
const FIVE_YEAR_HEIGHT = 0.74;

const fiveYear = (): Line[] => {
  const [left, right] = windingPath([320, 246], [404, 82], 170, 8, 78, { wobble: 1.6, step: 14, seed: 61 });
  return [
    // Rolling hills further off, drawn fainter, one behind another.
    { d: sketch([[14, 118], [60, 96], [112, 88], [160, 96], [190, 104]], { wobble: 1.2, step: 16, seed: 31 }), far: true },
    { d: sketch([[176, 104], [228, 84], [282, 80], [330, 92]], { wobble: 1.2, step: 16, seed: 32 }), far: true },
    { d: sketch([[488, 92], [532, 70], [584, 64], [626, 72]], { wobble: 1.2, step: 16, seed: 38 }), far: true },
    // The near hill, the one you will climb, rising from the ground in front of you.
    { d: sketch([[14, 196], [90, 190], [170, 170], [240, 132], [300, 102], [360, 84], [420, 80], [480, 88], [540, 108], [600, 132], [626, 140]], { wobble: 1.8, step: 18, seed: 33 }) },
    // Tufts of grass on its face.
    tuft([540, 150], 34),
    tuft([592, 176], 35),
    tuft([110, 222], 36),
    tuft([480, 200], 37),
    { d: left },
    { d: right },
  ].map((line) => squashed(line, FIVE_YEAR_HEIGHT));
};

/** Each scene's lines, worked out once. */
const SCENES: Readonly<Record<Mark, readonly Line[]>> = { vision: vision(), "ten-year": tenYear(), "five-year": fiveYear() };

/**
 * Where each picture's field starts: the vision's and the 5-year mark's lines
 * all sit low, so their fields begin just above them, with no dead space over
 * the drawing to make the card taller (Noah, fourth round's follow-up). The
 * 10-year range fills its field, as before.
 */
const SCENE_TOP: Readonly<Record<Mark, number>> = { vision: 88, "ten-year": 0, "five-year": 88 };

const SVG = "http://www.w3.org/2000/svg";

export function markScene(kind: Mark): SVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", `scene scene-${kind}`);
  svg.setAttribute("viewBox", `0 ${SCENE_TOP[kind]} 640 ${240 - SCENE_TOP[kind]}`);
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
