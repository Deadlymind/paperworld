// Draws folded paper: who is in front of whom, how light falls on it, and its shadow.
import { cos, sin } from "./exact";
import { facing, type Frame, lift } from "./fold";
import { add, cutOut, dot, type Matrix, mul, type Point, turning, unit, type Vec } from "./vec";

/** Degrees. Yaw goes around the model, pitch lifts the eye: 90 looks straight down. */
export type View = { yaw: number; pitch: number };
export type Eye = { right: Vec; up: Vec; back: Vec };
export function eyeOf({ yaw, pitch }: View): Eye {
  const [a, e] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180];
  const [ca, sa, ce, se] = [cos(a), sin(a), cos(e), sin(e)];
  return { right: [ca, 0, -sa], up: [-sa * se, ce, -ca * se], back: [sa * ce, se, ca * ce] };
}
/** Screen place of a point: x to the right, y down. */
export const seen = (eye: Eye, point: Vec): Point => [dot(eye.right, point), -dot(eye.up, point)];

/** The lamp stands behind the reader's left shoulder and moves along. */
const lamp = unit([-0.52, 0.66, 0.56]);
export const lampFor = ({ right, up, back }: Eye): Vec => add(add(mul(right, lamp[0]), mul(up, lamp[1])), mul(back, lamp[2]));

export type Sheet = {
  key: string;
  poly: readonly Point[];
  pieces: readonly (readonly Point[])[];
  frame: Frame;
};
export type Seen = {
  key: string;
  /** Corners on screen. */
  shape: Point[];
  /** From sheet coordinates to the screen. */
  matrix: Matrix;
  /** Whether the printed side shows. */
  front: boolean;
  /** -0.4 in full light to 1 in the shade. */
  shade: number;
};

type Work = Seen & { pieces: Point[][]; plane: Vec; box: [number, number, number, number]; near: number };

/** The sheets as the eye sees them, farthest first. */
export function look(sheets: readonly Sheet[], view: View): Seen[] {
  const eye = eyeOf(view);
  const light = lampFor(eye);
  const all: Work[] = [];
  for (const { key, poly, pieces, frame } of sheets) {
    const normal = facing(frame);
    const towards = dot(normal, eye.back);
    // Paper seen exactly from its edge has no surface to draw.
    if (Math.abs(towards) < 0.004) continue;
    const corners = poly.map((point) => lift(frame, point));
    const shape = corners.map((corner) => seen(eye, corner));
    const front = towards > 0;
    const [ox, oy] = seen(eye, frame.o);
    const [ux, uy] = seen(eye, frame.u);
    const [dx, dy] = seen(eye, frame.d);
    const matrix: Matrix = [ux, uy, dx, dy, ox, oy];
    const lit = dot(normal, light) * (front ? 1 : -1);
    const depth = corners.map((corner) => dot(eye.back, corner));
    // Height over the screen as a plane: near = plane · (x, y, 1).
    const out: Vec = [dot(normal, eye.right), dot(normal, eye.up), towards];
    const reach = dot(normal, corners[0]);
    const xs = shape.map((point) => point[0]);
    const ys = shape.map((point) => point[1]);
    all.push({
      key,
      shape,
      matrix,
      front,
      shade: shadeOf(lit, front),
      pieces: pieces.map((piece) => piece.map(([x, y]): Point => [ox + ux * x + dx * y, oy + uy * x + dy * y])),
      plane: [-out[0] / towards, out[1] / towards, reach / towards],
      box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      near: depth.reduce((sum, value) => sum + value, 0) / depth.length,
    });
  }
  return sorted(all).map(({ key, shape, matrix, front, shade }) => ({ key, shape, matrix, front, shade }));
}

function shadeOf(lit: number, front: boolean): number {
  const light = Math.max(-0.35, lit);
  const shade = light > 0.72 ? -0.35 * ((light - 0.72) / 0.28) : 0.86 * ((0.72 - light) / 1.07) ** 0.9;
  return front ? shade : Math.min(1, shade * 0.8 + 0.16);
}

const heightAt = (plane: Vec, [x, y]: Point) => plane[0] * x + plane[1] * y + plane[2];

/** Which of two sheets is in front, where they cover each other: 1 for a, -1 for b, 0 when they never meet. */
function before(a: Work, b: Work): number {
  const [al, at, ar, ab] = a.box;
  const [bl, bt, br, bb] = b.box;
  if (al >= br - 1e-6 || bl >= ar - 1e-6 || at >= bb - 1e-6 || bt >= ab - 1e-6) return 0;
  let best = 0;
  let most = 1e-4;
  for (const one of a.pieces) {
    for (const other of b.pieces) {
      const common = cutOut(one, other);
      if (common.length < 3) continue;
      const area = Math.abs(turning(common));
      if (area <= most * 1e-2) continue;
      let [x, y] = [0, 0];
      for (const point of common) {
        x += point[0] / common.length;
        y += point[1] / common.length;
      }
      const gap = heightAt(a.plane, [x, y]) - heightAt(b.plane, [x, y]);
      const weight = area * Math.abs(gap);
      if (weight > most) [best, most] = [Math.sign(gap), weight];
    }
  }
  return best;
}

/** Sorts by who covers whom. Middles alone would be wrong for large faces next to small ones. */
function sorted(all: readonly Work[]): Work[] {
  const under: number[][] = all.map(() => []);
  const waits = all.map(() => 0);
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const front = before(all[i], all[j]);
      if (!front) continue;
      const [low, high] = front > 0 ? [j, i] : [i, j];
      under[low].push(high);
      waits[high] += 1;
    }
  }
  const left = new Set(all.keys());
  const order: Work[] = [];
  while (left.size) {
    let next = -1;
    let score = Infinity;
    for (const index of left) {
      // Nothing left below it, or, in the rare ring of overlaps, the least covered one.
      const cost = waits[index] * 1e6 + all[index].near;
      if (cost < score) [next, score] = [index, cost];
    }
    left.delete(next);
    order.push(all[next]);
    for (const above of under[next]) waits[above] -= 1;
  }
  return order;
}

/** The shadow on the table at height 0, as polygons that all turn the same way. */
export function shadow(sheets: readonly Sheet[], view: View): Point[][] {
  const eye = eyeOf(view);
  const light = lampFor(eye);
  if (light[1] < 0.15) return [];
  return sheets.map(({ poly, frame }) => {
    const shape = poly.map((point) => {
      const corner = lift(frame, point);
      return seen(eye, add(corner, mul(light, -corner[1] / light[1])));
    });
    return turning(shape) < 0 ? shape.reverse() : shape;
  });
}

