// The skin around a cloud of points: what you get by wrapping them in paper.
import type { Mesh } from "./skin";
import { cross, dot, size, sub, unit, type Vec } from "./vec";

type Side = { corners: [number, number, number]; normal: Vec; reach: number };

export function hull(points: readonly Vec[]): Mesh {
  const spread = Math.max(...points.map(size)) || 1;
  const skin = spread * 1e-7;
  const sideOf = (a: number, b: number, c: number): Side => {
    const normal = unit(cross(sub(points[b], points[a]), sub(points[c], points[a])));
    return { corners: [a, b, c], normal, reach: dot(normal, points[a]) };
  };
  const above = (side: Side, point: number) => dot(side.normal, points[point]) - side.reach;

  // Start with four points that do not lie in one plane.
  const far = (score: (point: Vec, index: number) => number) => points.reduce((best, point, index) => (score(point, index) > score(points[best], best) ? index : best), 0);
  const a = far((p) => p[0] + p[1] * 0.01);
  const b = far((p) => size(sub(p, points[a])));
  const c = far((p) => size(cross(sub(p, points[a]), sub(points[b], points[a]))));
  const base = sideOf(a, b, c);
  const d = far((_, index) => Math.abs(above(base, index)));
  if (Math.abs(above(base, d)) <= skin) return { points: [...points], faces: [] };
  let sides = above(base, d) > 0 ? [sideOf(a, c, b), sideOf(a, b, d), sideOf(b, c, d), sideOf(c, a, d)] : [base, sideOf(b, a, d), sideOf(c, b, d), sideOf(a, c, d)];

  for (let point = 0; point < points.length; point += 1) {
    if (point === a || point === b || point === c || point === d) continue;
    const seen = sides.filter((side) => above(side, point) > skin);
    if (!seen.length) continue;
    const rim = new Map<string, [number, number]>();
    for (const { corners } of seen) {
      corners.forEach((from, i) => {
        const to = corners[(i + 1) % 3];
        // An edge between two seen sides is inside; one with a single seen side is on the rim.
        if (!rim.delete(`${to},${from}`)) rim.set(`${from},${to}`, [from, to]);
      });
    }
    sides = sides.filter((side) => !seen.includes(side));
    for (const [from, to] of rim.values()) sides.push(sideOf(from, to, point));
  }
  return { points: [...points], faces: sides.map((side) => side.corners) };
}
