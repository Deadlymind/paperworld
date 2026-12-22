// Printed patterns as plain outlines, cut off at the rim of each face, so that they
// stay sharp in print at any size. Everything is in millimetres on the net.
import { type Frame, lift } from "./fold";
import { land, landStep } from "./land";
import { contains, cutOut, dot, isConvex, type Point, type Vec } from "./vec";
import type { PaperFace } from "./unfold";

export const patternKinds = ["plain", "stripes", "dots", "stars", "checks", "world"] as const;
export type PatternKind = (typeof patternKinds)[number];
/** `size` is the distance from one motif to the next, in millimetres. */
export type Pattern = { kind: PatternKind; size: number; /** null: white, or a darker tone on pale paper. */ colour: string | null };
export const patternSizes = { smallest: 3, largest: 30 } as const;
export const usualSize: Record<PatternKind, number> = { plain: 8, stripes: 8, dots: 7, stars: 10, checks: 12, world: 3.5 };

const short = (value: number): string => String(Math.round(value * 100) / 100);
/** A closed outline as path data. */
export const outlineOf = (points: readonly Point[]): string => `M${points.map(([x, y]) => `${short(x)} ${short(y)}`).join("L")}Z`;
const roundAt = ([x, y]: Point, r: number): string => `M${short(x - r)} ${short(y)}a${short(r)} ${short(r)} 0 1 0 ${short(2 * r)} 0a${short(r)} ${short(r)} 0 1 0 ${short(-2 * r)} 0Z`;

/** The direction on the paper that runs level around the standing model, with the top of the model above it. */
export function levelOf({ u, d }: Frame): Point {
  let [x, y] = [d[1], -u[1]];
  if (Math.hypot(x, y) < 0.05) [x, y] = [d[2], -u[2]];
  const length = Math.hypot(x, y) || 1;
  [x, y] = [x / length, y / length];
  const down = -u[1] * y + d[1] * x;
  const front = -u[2] * y + d[2] * x;
  const upsideDown = Math.abs(down) > 0.05 ? down > 0 : front < 0;
  return upsideDown ? [-x, -y] : [x, y];
}

export const centreOf = (polygon: readonly Point[]): Point => {
  let [x, y, area] = [0, 0, 0];
  for (let i = 0; i < polygon.length; i += 1) {
    const [a, b] = [polygon[i], polygon[(i + 1) % polygon.length]];
    const part = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * part;
    y += (a[1] + b[1]) * part;
    area += part * 3;
  }
  return area ? [x / area, y / area] : polygon[0];
};

/** Distance from a point to the nearest side. */
export function roomAt(polygon: readonly Point[], [x, y]: Point): number {
  let least = Infinity;
  for (let i = 0; i < polygon.length; i += 1) {
    const [a, b] = [polygon[i], polygon[(i + 1) % polygon.length]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
  }
  return least;
}

const isLand = (longitude: number, latitude: number): boolean => {
  const columns = 360 / landStep;
  const column = Math.floor((((longitude + 180) % 360) + 360) % 360 / landStep) % columns;
  const row = Math.min(180 / landStep - 1, Math.max(0, Math.floor((90 - latitude) / landStep)));
  const index = row * columns + column;
  return ((bits()[index >> 3] >> (7 - (index & 7))) & 1) === 1;
};
let unpacked: Uint8Array | undefined;
const bits = (): Uint8Array => {
  unpacked ??= Uint8Array.from(atob(land), (letter) => letter.charCodeAt(0));
  return unpacked;
};

/** The pattern on one face as path data. `standing` is the place of the face in the finished model. */
export function patternOn(face: PaperFace, standing: Frame, { kind, size }: Pattern, height: number): string {
  if (kind === "plain") return "";
  const { poly, pieces } = face;
  const convex = isConvex(poly);
  /** Draws a motif, whole where it fits and cut at the rim where it does not. */
  const stamp = (motif: readonly Point[], middle: Point, reach: number, whole: string): string => {
    const room = roomAt(poly, middle);
    const inside = contains(poly, middle);
    if (room >= reach) return inside ? whole : "";
    return (convex ? [poly] : pieces).map((piece) => cutOut(motif, piece)).filter((cut) => cut.length > 2).map(outlineOf).join("");
  };

  if (kind === "world") return world(face, standing, size, height, stamp);

  const [c, s] = levelOf(standing);
  const middle = centreOf(poly);
  // A grid that is level on the model: `along` runs around it, `up` rises from the lowest corner of the face.
  const along = poly.map(([x, y]) => (x - middle[0]) * c + (y - middle[1]) * s);
  const down = poly.map(([x, y]) => -(x - middle[0]) * s + (y - middle[1]) * c);
  const [left, right, top, bottom] = [Math.min(...along), Math.max(...along), Math.min(...down), Math.max(...down)];
  const place = (x: number, y: number): Point => [middle[0] + x * c - y * s, middle[1] + x * s + y * c];
  const block = (x: number, y: number, w: number, h: number): Point[] => [place(x, y), place(x + w, y), place(x + w, y + h), place(x, y + h)];
  const clipped = (shape: readonly Point[]): string => pieces.map((piece) => cutOut(piece, shape)).filter((cut) => cut.length > 2).map(outlineOf).join("");

  let path = "";
  if (kind === "stripes") {
    for (let y = bottom - size * 0.75; y > top - size; y -= size) path += clipped(block(left - 1, y, right - left + 2, size / 2));
    return path;
  }
  if (kind === "checks") {
    const cell = size / 2;
    for (let row = 1, y = bottom - cell; y > top - cell; row += 1, y -= cell) {
      const from = Math.ceil(-left / cell + 0.5);
      for (let column = -from; (column - 0.5) * cell < right; column += 1) if ((row + column) % 2) path += clipped(block((column - 0.5) * cell, y, cell, cell));
    }
    return path;
  }
  const rise = size * (kind === "stars" ? 0.9 : Math.sqrt(3) / 2);
  const rows = Math.ceil(Math.max(-top, bottom) / rise) + 1;
  const columns = Math.ceil(Math.max(-left, right) / size) + 1;
  const reach = size * (kind === "stars" ? 0.36 : 0.27);
  for (let row = -rows; row <= rows; row += 1) {
    for (let column = -columns; column <= columns; column += 1) {
      const spot = place((column + (row % 2 ? 0.5 : 0)) * size, row * rise);
      const motif = kind === "stars" ? starAt(spot, reach, c, s) : ringAt(spot, reach);
      path += stamp(motif, spot, reach, kind === "stars" ? outlineOf(motif) : roundAt(spot, reach));
    }
  }
  return path;
}

const ringAt = ([x, y]: Point, r: number, corners = 24): Point[] =>
  Array.from({ length: corners }, (_, i): Point => [x + r * Math.cos((2 * Math.PI * i) / corners), y + r * Math.sin((2 * Math.PI * i) / corners)]);
const starAt = ([x, y]: Point, r: number, c: number, s: number): Point[] =>
  Array.from({ length: 10 }, (_, i): Point => {
    const reach = i % 2 ? r * 0.44 : r;
    const [across, up] = [Math.sin((Math.PI * i) / 5) * reach, -Math.cos((Math.PI * i) / 5) * reach];
    return [x + across * c - up * s, y + across * s + up * c];
  });

/** The continents in dots, seen from the middle of the model: on a globe of 20 faces they line up across every fold. */
function world(face: PaperFace, standing: Frame, size: number, height: number, stamp: (motif: readonly Point[], middle: Point, reach: number, whole: string) => string): string {
  const { u, d } = standing;
  const normal: Vec = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const heart: Vec = [0, height / 2, 0];
  const from: Vec = [standing.o[0] - heart[0], standing.o[1] - heart[1], standing.o[2] - heart[2]];
  const reach = dot(normal, from);
  // Faces that look past the middle of a hollow model would show the map inside out.
  if (reach <= height * 0.02) return "";
  const step = Math.min(15, Math.max(2.4, (size / (height * 0.47)) * (180 / Math.PI)));
  const rows = Math.round(180 / step);
  const radius = size * 0.34;
  const box = face.poly.map((point) => {
    const [x, y, z] = lift(standing, point);
    const [a, b, e] = [x - heart[0], y - heart[1], z - heart[2]];
    return Math.asin(b / Math.hypot(a, b, e)) * (180 / Math.PI);
  });
  // A great circle can climb over both of its ends, hence the generous rim.
  const [low, high] = [Math.min(...box) - 22, Math.max(...box) + 22];
  let path = "";
  for (let row = 0; row < rows; row += 1) {
    const latitude = 90 - ((row + 0.5) * 180) / rows;
    if (latitude < low || latitude > high) continue;
    const ring = Math.cos((latitude * Math.PI) / 180);
    const count = Math.max(1, Math.round((360 / step) * ring));
    for (let i = 0; i < count; i += 1) {
      const longitude = -180 + ((i + 0.5) * 360) / count;
      if (!isLand(longitude, latitude)) continue;
      // Africa and Europe look at the reader.
      const angle = ((longitude - 15) * Math.PI) / 180;
      const ray: Vec = [Math.sin(angle) * ring, Math.sin((latitude * Math.PI) / 180), Math.cos(angle) * ring];
      const meets = dot(normal, ray);
      if (meets < 0.2) continue;
      const t = reach / meets;
      const at: Vec = [ray[0] * t - from[0], ray[1] * t - from[1], ray[2] * t - from[2]];
      const spot: Point = [dot(at, u), dot(at, d)];
      if (roomAt(face.poly, spot) > radius && !contains(face.poly, spot)) continue;
      path += stamp(ringAt(spot, radius), spot, radius, roundAt(spot, radius));
    }
  }
  return path;
}
