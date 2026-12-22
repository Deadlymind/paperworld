// Small vector maths. Space is right-handed: x to the right, y up, z towards the viewer.
// Paper is measured like a screen: x to the right, y down.
import { cos, far, sin } from "./exact";
export type Vec = [number, number, number];
export type Point = [number, number];

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Vec, by: number): Vec => [a[0] * by, a[1] * by, a[2] * by];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = (a: Vec): number => far(a[0], a[1], a[2]);
export const unit = (a: Vec): Vec => mul(a, 1 / (size(a) || 1));
export const mix = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const middle = (points: readonly Vec[]): Vec => mul(points.reduce(add, [0, 0, 0] as Vec), 1 / (points.length || 1));

export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Eases in and out between 0 and 1. */
export const smooth = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** The plane of a polygon, found by Newell's method: good for any corner count, and for slightly bent faces. */
export function normalOf(points: readonly Vec[]): Vec {
  const sum: Vec = [0, 0, 0];
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum[0] += (a[1] - b[1]) * (a[2] + b[2]);
    sum[1] += (a[2] - b[2]) * (a[0] + b[0]);
    sum[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return sum;
}

/** Twice the signed area. Positive when the corners run clockwise on paper, where y points down. */
export function turning(polygon: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const [x, y] = polygon[i];
    const [u, v] = polygon[(i + 1) % polygon.length];
    sum += x * v - u * y;
  }
  return sum;
}
export const areaOf = (polygon: readonly Point[]): number => Math.abs(turning(polygon)) / 2;

export type Box = { x: number; y: number; w: number; h: number };
export function boxOf(points: Iterable<readonly number[]>): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const point of points) {
    if (point[0] < left) left = point[0];
    if (point[0] > right) right = point[0];
    if (point[1] < top) top = point[1];
    if (point[1] > bottom) bottom = point[1];
  }
  return left > right ? { x: 0, y: 0, w: 0, h: 0 } : { x: left, y: top, w: right - left, h: bottom - top };
}

/** A flat move as in SVG and PDF: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
export const still: Matrix = [1, 0, 0, 1, 0, 0];
export const through = ([a, b, c, d, e, f]: Matrix, [x, y]: Point): Point => [a * x + c * y + e, b * x + d * y + f];
/** First `inner`, then `outer`. */
export const compose = (outer: Matrix, inner: Matrix): Matrix => [
  outer[0] * inner[0] + outer[2] * inner[1],
  outer[1] * inner[0] + outer[3] * inner[1],
  outer[0] * inner[2] + outer[2] * inner[3],
  outer[1] * inner[2] + outer[3] * inner[3],
  outer[0] * inner[4] + outer[2] * inner[5] + outer[4],
  outer[1] * inner[4] + outer[3] * inner[5] + outer[5],
];
export function inverse([a, b, c, d, e, f]: Matrix): Matrix {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
export const turn = (degrees: number): Matrix => {
  const angle = (degrees * Math.PI) / 180;
  const [c, s] = [cos(angle), sin(angle)];
  return [c, s, -s, c, 0, 0];
};

/** Which side of the line a→b a point is on. Its size is the distance times the length of a→b. */
const beside = (a: Point, b: Point, p: Point): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

export function contains(polygon: readonly Point[], [x, y]: Point): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** The part of any polygon that lies inside a convex one. */
export function cutOut(polygon: readonly Point[], convex: readonly Point[]): Point[] {
  const sign = turning(convex) < 0 ? -1 : 1;
  let rest: Point[] = [...polygon];
  for (let i = 0; i < convex.length && rest.length; i += 1) {
    const a = convex[i];
    const b = convex[(i + 1) % convex.length];
    const next: Point[] = [];
    let from = rest[rest.length - 1];
    let was = beside(a, b, from) * sign;
    for (const to of rest) {
      const now = beside(a, b, to) * sign;
      if (now >= 0 !== was >= 0) {
        const t = was / (was - now);
        next.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
      }
      if (now >= 0) next.push(to);
      [from, was] = [to, now];
    }
    rest = next;
  }
  return rest;
}

/** Cuts a polygon without holes into triangles, given as positions in the list. */
export function triangles(polygon: readonly Point[]): number[][] {
  const left = polygon.map((_, index) => index);
  const sign = turning(polygon) < 0 ? -1 : 1;
  const found: number[][] = [];
  while (left.length > 3) {
    let best = -1;
    let bestShape = -Infinity;
    for (let i = 0; i < left.length; i += 1) {
      const ids = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]];
      const [a, b, c] = ids.map((id) => polygon[id]);
      const bend = beside(a, b, c) * sign;
      if (bend <= 1e-12) continue;
      const blocked = left.some((id) => {
        if (ids.includes(id)) return false;
        const p = polygon[id];
        return beside(a, b, p) * sign >= 0 && beside(b, c, p) * sign >= 0 && beside(c, a, p) * sign >= 0;
      });
      if (blocked) continue;
      // Prefer well shaped triangles over slivers.
      const longest = Math.max(far(b[0] - a[0], b[1] - a[1]), far(c[0] - b[0], c[1] - b[1]), far(a[0] - c[0], a[1] - c[1]));
      const shape = bend / (longest * longest);
      if (shape > bestShape) [best, bestShape] = [i, shape];
    }
    // Only a polygon that crosses itself has no ear left. Cut it anyway rather than never finish.
    const at = best < 0 ? 0 : best;
    found.push([left[(at + left.length - 1) % left.length], left[at], left[(at + 1) % left.length]]);
    left.splice(at, 1);
  }
  if (left.length === 3) found.push(left);
  return found;
}

export function isConvex(polygon: readonly Point[]): boolean {
  const sign = turning(polygon) < 0 ? -1 : 1;
  return polygon.every((b, i) => {
    const a = polygon[(i + polygon.length - 1) % polygon.length];
    const c = polygon[(i + 1) % polygon.length];
    const scale = far(b[0] - a[0], b[1] - a[1]) * far(c[0] - b[0], c[1] - b[1]);
    return beside(a, b, c) * sign >= -1e-7 * scale;
  });
}

/** True when two convex polygons share more than a rim of `slack`. */
export function overlaps(a: readonly Point[], b: readonly Point[], slack = 0.01): boolean {
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i += 1) {
      const [x, y] = polygon[i];
      const [u, v] = polygon[(i + 1) % polygon.length];
      const length = far(u - x, v - y);
      if (length < 1e-9) continue;
      const nx = (v - y) / length;
      const ny = (x - u) / length;
      let [lowA, highA, lowB, highB] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of a) {
        const at = p[0] * nx + p[1] * ny;
        if (at < lowA) lowA = at;
        if (at > highA) highA = at;
      }
      for (const p of b) {
        const at = p[0] * nx + p[1] * ny;
        if (at < lowB) lowB = at;
        if (at > highB) highB = at;
      }
      if (lowB >= highA - slack || lowA >= highB - slack) return false;
    }
  }
  return true;
}

/** The corners on the outside of a cloud of points, in order. */
export function outline(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const half = (list: Point[]) => {
    const chain: Point[] = [];
    for (const p of list) {
      // No tolerance: on an upright side, where rounding decides the order, it would drop an end instead of a point in between.
      while (chain.length > 1 && beside(chain[chain.length - 2], chain[chain.length - 1], p) <= 0) chain.pop();
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** The same surface in triangles only. */
export function layTriangles({ points, faces }: { points: Vec[]; faces: number[][] }): { points: Vec[]; faces: number[][] } {
  return {
    points,
    faces: faces.flatMap((face) => {
      if (face.length === 3) return [face];
      const corners = face.map((id) => points[id]);
      const normal = unit(normalOf(corners));
      const along = unit(sub(corners[1], corners[0]));
      const inwards = cross(normal, along);
      const flat = corners.map((corner): Point => [dot(sub(corner, corners[0]), along), -dot(sub(corner, corners[0]), inwards)]);
      return triangles(flat).map((three) => three.map((i) => face[i]));
    }),
  };
}
