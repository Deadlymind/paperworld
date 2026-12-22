import { expect, it } from "vitest";
import { solidOf } from "./mesh";
import { foldable } from "./own";
import { type Mesh, ownersOf, skinOf } from "./skin";
import { dice } from "./solids";
import { cross, dot, type Vec } from "./vec";

const corners: Vec[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const walls = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [1, 2, 6, 5], [0, 4, 7, 3]];
/** Cubes as building blocks, each with all of its six walls, or in triangles. */
function blocks(places: readonly Vec[], triangles = false): Mesh {
  const points = places.flatMap(([x, y, z]) => corners.map(([a, b, c]): Vec => [a + x, b + y, c + z]));
  const quads = places.flatMap((_, i) => walls.map((wall) => wall.map((corner) => corner + i * 8)));
  // Neighbours cut their common wall along different diagonals.
  return { points, faces: triangles ? quads.flatMap(([a, b, c, d], i) => (i % 5 < 2 ? [[a, b, c], [a, c, d]] : [[b, c, d], [b, d, a]])) : quads };
}
const volumeOf = ({ points, faces }: Mesh) =>
  faces.reduce((sum, face) => sum + face.slice(2).reduce((part, _, i) => part + dot(points[face[0]], cross(points[face[i + 1]], points[face[i + 2]])) / 6, 0), 0);
const isClosed = (mesh: Mesh) => [...ownersOf(mesh.faces).values()].every((list) => list.length === 2);

it("leaves out walls that nobody would see", () => {
  const box = solidOf(blocks([[0, 0, 0], [1, 0, 0]]));
  expect([box.faces.length, box.spread]).toEqual([6, [2, 1, 1]]);
  expect(solidOf(blocks([[0, 0, 0], [1, 0, 0]], true)).faces).toHaveLength(6);
  // One wall instead of two.
  const { points, faces } = blocks([[0, 0, 0], [1, 0, 0]]);
  expect(solidOf({ points, faces: faces.filter((_, i) => i !== 4) }).faces).toHaveLength(6);
  // Everything in the middle of a large block.
  const range = [0, 1, 2];
  const block = blocks(range.flatMap((x) => range.flatMap((y) => range.map((z): Vec => [x, y, z]))));
  expect(volumeOf(skinOf(block))).toBeCloseTo(27, 9);
  expect(solidOf(block).faces).toHaveLength(6);
});

it("takes a face once that was written for both of its sides", () => {
  const { points, faces } = blocks([[0, 0, 0]]);
  const both = { points, faces: faces.flatMap((face) => [face, [...face].reverse()]) };
  expect(solidOf(both).faces).toHaveLength(6);
  // Or simply twice.
  expect(solidOf({ points, faces: [...faces, faces[2]] }).faces).toHaveLength(6);
});

it("takes bodies apart that touch along an edge", () => {
  const steps = blocks([[0, 0, 0], [1, 1, 0]]);
  const skin = skinOf(steps);
  expect(isClosed(skin)).toBe(true);
  expect([skin.points.length, skin.faces.length]).toEqual([16, 24]);
  expect(solidOf(steps).edges).toHaveLength(24);
  // A second look at the result comes to the same end.
  expect(solidOf(solidOf(steps)).edges).toHaveLength(24);
  const chess = blocks([[0, 0, 0], [1, 1, 0], [2, 0, 0], [0, 2, 0], [2, 2, 0]], true);
  expect(solidOf(chess).faces).toHaveLength(30);
});

it("keeps the volume of any heap of blocks", () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    const next = dice(seed);
    const places = Array.from({ length: 27 }, (_, i): Vec => [i % 3, Math.floor(i / 3) % 3, Math.floor(i / 9)]).filter(() => next() < 0.45);
    const skin = skinOf(blocks(places, seed % 2 === 0));
    const solid = solidOf(skin);
    for (const mesh of [skin, solid, solidOf(solid)]) expect(isClosed(mesh)).toBe(true);
    expect(volumeOf(skin)).toBeCloseTo(places.length, 9);
    // The solid is one high.
    const floors = places.map(([, y]) => y);
    expect(volumeOf(solid) * (Math.max(...floors) - Math.min(...floors) + 1) ** 3).toBeCloseTo(places.length, 6);
  }
});

it("reduces a body with walls inside", () => {
  const { points, faces } = blocks([[0, 0, 0], [0, 1, 0], [0, 2, 0], [1, 2, 0]], true);
  const work = foldable({ points, faces });
  for (let step = work.next(); !step.done; step = work.next());
  expect(solidOf({ points, faces }).faces).toHaveLength(8);
});

it("says so when three sheets meet at one edge", () => {
  const { points, faces } = blocks([[0, 0, 0]]);
  expect(() => skinOf({ points: [...points, [0.5, 5, -1]], faces: [...faces, [0, 1, 8]] })).toThrow(/More than two faces/);
});
