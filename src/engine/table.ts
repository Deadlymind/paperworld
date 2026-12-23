// The model on the table, anywhere between folded and flat on its sheet.
import type { Body, Model } from "./design";
import { cos, sin } from "./exact";
import { blendFrames, depths, facing, type Frame, lift, pose, poseTab } from "./fold";
import { type Eye, eyeOf, look, type Seen, seen, shadow, type Sheet, type View } from "./scene";
import { overlap, type Page, roomOf } from "./sheets";
import { type ShapeRef, shapeOf } from "./solids";
import type { Net, Side } from "./unfold";
import { add, type Box, boxOf, compose, dot, lerp, type Matrix, mul, type Point, smooth, still, type Vec } from "./vec";

/** From where a shape is shown until the visitor turns it. */
export const usualView = (shape: ShapeRef): View => ({ yaw: (shape.kind === "shape" ? shapeOf(shape.id)?.yaw : undefined) ?? 32, pitch: 24 });

export type TableScene = {
  seen: Seen[];
  /** The shadow as outlines that all turn the same way. */
  cast: Point[][];
  /** From millimetres on the sheet to the screen. */
  ground: Matrix;
  frames: Frame[];
  view: View;
  eye: Eye;
  /** How far the model had to be lifted so that nothing sinks into the table. */
  raised: number;
};

const spin = ({ o, u, d }: Frame, degrees: number): Frame => {
  const angle = (degrees * Math.PI) / 180;
  const [c, s] = [cos(angle), sin(angle)];
  const around = ([x, y, z]: Vec): Vec => [x * c + z * s, y, -x * s + z * c];
  return { o: around(o), u: around(u), d: around(d) };
};
/** The size of a sheet, or of all that are taped together with it, and where its middle lies in the millimetres of this one. */
function paperAround(page: Page): Box {
  if (!page.tile) return { x: page.w / 2, y: page.h / 2, w: page.w, h: page.h };
  const { column, row, columns, rows } = page.tile;
  const room = roomOf(page);
  const [stepX, stepY] = [room.w - overlap, room.h - overlap];
  return { x: page.w / 2 + ((columns - 1) / 2 - column) * stepX, y: page.h / 2 + ((rows - 1) / 2 - row) * stepY, w: page.w + (columns - 1) * stepX, h: page.h + (rows - 1) * stepY };
}
/** Where a part lies when it is flat in its place on the sheet, with the middle of the sheet at the origin. */
const flatFrame = ([a, b, c, d, e, f]: Matrix, { x, y }: Box): Frame => ({ o: [e - x, 0, f - y], u: [a, 0, b], d: [c, 0, d] });
/** The parts of a model that takes several sheets lie as if the sheets were laid out in rows. Taped together, they count as one. */
function flatFrames({ net, layout }: Model): Frame[] {
  const { pages } = layout;
  const placed = net.parts.map((_, part) => {
    const on = pages.findIndex(({ placements }) => placements.some((one) => one.part === part));
    return { on, at: pages[on].placements.find((one) => one.part === part)?.at ?? still };
  });
  const spots = [...new Set(placed.map(({ on }) => on))].sort((a, b) => a - b);
  const papers = spots.map((on) => paperAround(pages[on]));
  const [wide, high] = [Math.max(...papers.map(({ w }) => w)) + 14, Math.max(...papers.map(({ h }) => h)) + 14];
  const columns = Math.ceil(Math.sqrt(spots.length));
  const rows = Math.ceil(spots.length / columns);
  return placed.map(({ on, at }) => {
    const spot = spots.indexOf(on);
    const frame = flatFrame(at, papers[spot]);
    return { ...frame, o: add(frame.o, [((spot % columns) - (columns - 1) / 2) * wide, 0, (Math.floor(spot / columns) - (rows - 1) / 2) * high]) };
  });
}

type Moves = { least: number; flat: Frame[]; pivots: Point[]; depth: number[]; deepest: number; box: Box };
const known = new WeakMap<Net, Moves>();
function movesOf(model: Model): Moves {
  const { net, standing } = model;
  const had = known.get(net);
  if (had) return had;
  const flat = flatFrames(model);
  const roots = net.parts.map(({ root }) => standing[root]);
  // The turn of the standing model that leaves it the least way to go.
  let [best, most] = [0, -Infinity];
  for (let angle = -180; angle < 180; angle += 5) {
    const near = roots.reduce((sum, root, part) => {
      const { u, d } = spin(root, angle);
      return sum + u[0] * flat[part].u[0] + u[2] * flat[part].u[2] + d[0] * flat[part].d[0] + d[2] * flat[part].d[2];
    }, 0);
    if (near > most + 1e-6) [best, most] = [angle, near];
  }
  const depth = depths(net);
  const box = boxOf(net.faces.flatMap(({ part, poly }) => poly.map((point) => lift(flat[part], point)).map(([x, , z]) => [x, z])));
  const moves: Moves = {
    box,
    least: best,
    flat,
    pivots: net.parts.map(({ root }) => {
      const box = boxOf(net.faces[root].poly);
      return [box.x + box.w / 2, box.y + box.h / 2];
    }),
    depth,
    deepest: Math.max(1, ...depth),
  };
  known.set(net, moves);
  return moves;
}

/** Where the paper lies when the model is flat, seen from straight above. */
export const lyingBox = (model: Model): Box => movesOf(model).box;

export type Look = {
  /** 0 is folded, 1 is flat on the sheet. */
  open: number;
  view: View;
  /** Whether the eye climbs above the sheet while the model opens. */
  climb: boolean;
  /** How far the standing model is turned on the sheet, in degrees. Usually so that it has the least way to go when it opens. */
  turned?: number;
  /** 0 to 1: how far the faces float apart. */
  apart?: number;
};

export function tableScene(model: Model, { open, view, climb, turned, apart = 0 }: Look): TableScene {
  const { net, layout, design, standing } = model;
  const { least, flat, pivots, depth, deepest } = movesOf(model);
  const closed = net.parts.map(({ root }) => spin(standing[root], turned ?? least));
  // Faces far from the middle open first, like the petals of a flower.
  const folded = (level: number) => (open <= 0 ? 1 : 1 - smooth((open - (1 - level / deepest) * 0.32) / 0.68));
  const settle = smooth((open - 0.06) / 0.9);
  const roots = net.parts.map((_, part) => (settle <= 0 ? closed[part] : settle >= 1 ? flat[part] : blendFrames(closed[part], flat[part], settle, pivots[part])));
  let frames = pose(net, roots, (fold) => folded(depth[fold.child.face]));
  if (apart > 0) frames = frames.map((frame) => ({ ...frame, o: add(frame.o, mul(facing(frame), apart * design.height * 0.34)) }));
  const sheets: Sheet[] = net.faces.map(({ id, poly, pieces }) => ({ key: `f${id}`, poly, pieces, frame: frames[id] }));
  if (open > 0.002 && apart <= 0) {
    net.seams.forEach((seam, index) => {
      const frame = poseTab(frames, seam, 0.97 * folded(Math.max(1, seam.tab ? depth[seam.tab.face] : 1)));
      if (frame && seam.tab) sheets.push({ key: `t${index}`, poly: seam.tab.poly, pieces: [seam.tab.poly], frame });
    });
  }
  // Whatever hangs lowest rests on the table.
  let low = Infinity;
  for (const { poly, frame } of sheets) for (const point of poly) low = Math.min(low, lift(frame, point)[1]);
  for (const sheet of sheets) sheet.frame = { ...sheet.frame, o: [sheet.frame.o[0], sheet.frame.o[1] - low, sheet.frame.o[2]] };
  frames = sheets.slice(0, net.faces.length).map(({ frame }) => frame);
  const rise = climb ? smooth(open) : 0;
  const now: View = { yaw: lerp(view.yaw, 0, rise), pitch: lerp(view.pitch, 90, rise) };
  const eye = eyeOf(now);
  // The far side of a closed body cannot be seen.
  const near = open <= 0.002 && apart <= 0 && !net.rims.length ? sheets.filter(({ frame }) => dot(facing(frame), eye.back) > 0) : sheets;
  const page = layout.pages[0];
  const [ox, oy] = seen(eye, [0, 0, 0]);
  const [ux, uy] = seen(eye, [1, 0, 0]);
  const [dx, dy] = seen(eye, [0, 0, 1]);
  return {
    seen: look(near, now),
    cast: shadow(sheets, now),
    ground: compose([ux, uy, dx, dy, ox, oy], [1, 0, 0, 1, -page.w / 2, -page.h / 2]),
    frames,
    view: now,
    eye,
    raised: -low,
  };
}

/** The finished model without a table to lie down on. */
export function standScene({ net, standing }: Body, view: View): { seen: Seen[]; cast: Point[][] } {
  const { back } = eyeOf(view);
  const sheets: Sheet[] = net.faces.map(({ id, poly, pieces }) => ({ key: `f${id}`, poly, pieces, frame: standing[id] }));
  return { seen: look(net.rims.length ? sheets : sheets.filter(({ frame }) => dot(facing(frame), back) > 0), view), cast: shadow(sheets, view) };
}

/** An edge of a face as it is seen right now. */
export const edgeSeen = ({ frames, eye }: TableScene, { face, a, b }: Side): [Point, Point] => [seen(eye, lift(frames[face], a)), seen(eye, lift(frames[face], b))];
