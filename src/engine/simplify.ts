// Fewer, larger faces: turns a detailed 3D model into one that can be folded.
// Repeatedly pulls the edge together whose loss changes the shape least (quadric error).
import { type Mesh, orient, weld } from "./mesh";
import { cross, dot, layTriangles, size, sub, type Vec } from "./vec";

/** The squared distance to a set of planes, as the ten numbers of a symmetric matrix. */
type Quadric = Float64Array;
const quadric = (n: Vec, d: number, weight: number): Quadric =>
  Float64Array.of(n[0] * n[0], n[0] * n[1], n[0] * n[2], n[0] * d, n[1] * n[1], n[1] * n[2], n[1] * d, n[2] * n[2], n[2] * d, d * d).map((value) => value * weight);
const gather = (into: Quadric, other: Quadric) => {
  for (let i = 0; i < 10; i += 1) into[i] += other[i];
};
const errorAt = (q: Quadric, [x, y, z]: Vec): number =>
  q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];

/** The point with the least error, or undefined when the planes do not fix one. */
function bestPoint(q: Quadric): Vec | undefined {
  const [a, b, c, d, e, f, g, h, i] = [q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8]];
  const det = a * (e * h - f * f) - b * (b * h - f * c) + c * (b * f - e * c);
  const sum = a + e + h;
  const scale = sum * sum * sum;
  if (!(Math.abs(det) > scale * 1e-5)) return undefined;
  return [
    -(d * (e * h - f * f) - b * (g * h - f * i) + c * (g * f - e * i)) / det,
    -(a * (g * h - i * f) - d * (b * h - f * c) + c * (b * i - g * c)) / det,
    -(a * (e * i - g * f) - b * (b * i - g * c) + d * (b * f - e * c)) / det,
  ];
}

type Entry = { cost: number; a: number; b: number; at: Vec; version: number };
/** A heap with the cheapest edge on top. */
class Heap {
  private readonly list: Entry[] = [];
  push(entry: Entry): void {
    const { list } = this;
    let at = list.push(entry) - 1;
    while (at > 0) {
      const up = (at - 1) >> 1;
      if (list[up].cost <= entry.cost) break;
      list[at] = list[up];
      at = up;
    }
    list[at] = entry;
  }
  pop(): Entry | undefined {
    const { list } = this;
    const top = list[0];
    const last = list.pop();
    if (!last || !list.length) return top;
    let at = 0;
    for (;;) {
      let down = at * 2 + 1;
      if (down >= list.length) break;
      if (down + 1 < list.length && list[down + 1].cost < list[down].cost) down += 1;
      if (list[down].cost >= last.cost) break;
      list[at] = list[down];
      at = down;
    }
    list[at] = last;
    return top;
  }
}

/** Works in slices: yields its progress from 0 to 1, so that the page stays alive, and returns the smaller mesh. */
export function* simplify(raw: Mesh, most: number): Generator<number, Mesh> {
  const { points, faces } = orient(weld(layTriangles(raw)));
  yield 0.05;
  const place = points.map((point): Vec => [...point]);
  const corners = faces.map((face) => [...face]);
  const alive = new Uint8Array(corners.length).fill(1);
  const around: Set<number>[] = points.map(() => new Set());
  const cost: Quadric[] = points.map(() => new Float64Array(10));
  const version = new Uint32Array(points.length);
  corners.forEach((face, index) => {
    const [a, b, c] = face.map((id) => place[id]);
    const normal = cross(sub(b, a), sub(c, a));
    const area = size(normal) || 1e-12;
    const n: Vec = [normal[0] / area, normal[1] / area, normal[2] / area];
    const plane = quadric(n, -dot(n, a), area);
    for (const id of face) {
      around[id].add(index);
      gather(cost[id], plane);
    }
  });
  // Open rims get a wall, so that they do not melt away.
  const uses = new Map<string, { a: number; b: number; face: number; count: number }>();
  corners.forEach((face, index) => {
    face.forEach((a, i) => {
      const b = face[(i + 1) % 3];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const known = uses.get(key);
      if (known) known.count += 1;
      else uses.set(key, { a, b, face: index, count: 1 });
    });
  });
  for (const { a, b, face, count } of uses.values()) {
    if (count > 1) continue;
    const [p, q, r] = corners[face].map((id) => place[id]);
    const along = sub(place[b], place[a]);
    const wall = cross(along, cross(sub(q, p), sub(r, p)));
    const length = size(wall) || 1;
    const n: Vec = [wall[0] / length, wall[1] / length, wall[2] / length];
    const plane = quadric(n, -dot(n, place[a]), 10 * dot(along, along));
    gather(cost[a], plane);
    gather(cost[b], plane);
  }
  yield 0.12;

  const heap = new Heap();
  const offer = (a: number, b: number) => {
    const both = cost[a].slice();
    gather(both, cost[b]);
    const [p, q] = [place[a], place[b]];
    const half: Vec = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    const choices: Vec[] = [p, q, half];
    const best = bestPoint(both);
    // Far outside the edge the best point is a spike, not a corner.
    if (best && size(sub(best, half)) < size(sub(p, q)) * 1.5) choices.push(best);
    let at = half;
    let least = Infinity;
    for (const choice of choices) {
      const error = errorAt(both, choice);
      if (error < least) [at, least] = [choice, error];
    }
    const reach = size(sub(p, q));
    heap.push({ cost: Math.max(0, least) + reach * reach * reach * reach * 1e-5, a, b, at, version: version[a] + version[b] });
  };
  for (const { a, b } of uses.values()) offer(a, b);
  yield 0.25;

  let left = corners.length;
  const total = Math.max(1, left - most);
  let clock = Date.now();
  while (left > most) {
    const entry = heap.pop();
    if (!entry) break;
    const { a, b, at } = entry;
    if (!around[a].size || !around[b].size || entry.version !== version[a] + version[b]) continue;
    const shared = [...around[a]].filter((face) => around[b].has(face));
    if (!shared.length) continue;
    const near = (id: number) => new Set([...around[id]].flatMap((face) => corners[face]));
    const [nearA, nearB] = [near(a), near(b)];
    let common = 0;
    for (const id of nearA) if (id !== a && id !== b && nearB.has(id)) common += 1;
    // More common neighbours than shared faces would pinch the surface into a fold without thickness.
    if (common !== shared.length) continue;
    const flips = [a, b].some((id) =>
      [...around[id]].some((face) => {
        if (shared.includes(face)) return false;
        const before = corners[face].map((corner) => place[corner]);
        const after = corners[face].map((corner) => (corner === id ? at : place[corner]));
        const [n, m] = [before, after].map(([p, q, r]) => cross(sub(q, p), sub(r, p)));
        const [ln, lm] = [size(n), size(m)];
        const longest = Math.max(...after.map((p, i) => size(sub(p, after[(i + 1) % 3]))));
        return dot(n, m) < 0.2 * ln * lm || lm < longest * longest * 0.03;
      }),
    );
    if (flips) continue;
    for (const face of shared) {
      alive[face] = 0;
      left -= 1;
      for (const id of corners[face]) around[id].delete(face);
    }
    for (const face of around[b]) {
      corners[face] = corners[face].map((id) => (id === b ? a : id));
      around[a].add(face);
    }
    around[b].clear();
    place[a] = at;
    gather(cost[a], cost[b]);
    version[a] += 1;
    version[b] += 1;
    for (const id of new Set([...around[a]].flatMap((face) => corners[face]))) if (id !== a) offer(a, id);
    if (Date.now() - clock > 12) {
      yield 0.25 + 0.75 * Math.min(1, 1 - (left - most) / total);
      clock = Date.now();
    }
  }
  return weld({ points: place, faces: corners.filter((_, face) => alive[face]) });
}
