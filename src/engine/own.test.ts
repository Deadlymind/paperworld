import { expect, it } from "vitest";
import { cos, sin } from "./exact";
import { maxFaces, solidOf } from "./mesh";
import { detail, foldable, ownShape, reduced, tip, trianglesIn } from "./own";
import { type Mesh, ModelError } from "./skin";
import { meshOf, solidFor } from "./solids";
import { boxOf, type Vec } from "./vec";

/** A ball with waves in its surface, made of far more triangles than anyone would fold. */
function wavy(rings: number): Mesh {
  const around = rings * 2;
  const place = (ring: number, step: number): Vec => {
    const [a, b] = [(Math.PI * ring) / rings, (2 * Math.PI * step) / around];
    const reach = 1 + 0.2 * sin(5 * a) * cos(3 * b);
    return [sin(a) * cos(b) * reach, -cos(a) * reach, sin(a) * sin(b) * reach];
  };
  const points: Vec[] = [place(0, 0)];
  for (let ring = 1; ring < rings; ring += 1) for (let step = 0; step < around; step += 1) points.push(place(ring, step));
  points.push(place(rings, 0));
  const at = (ring: number, step: number) => 1 + (ring - 1) * around + (step % around);
  const faces: number[][] = [];
  for (let step = 0; step < around; step += 1) {
    faces.push([0, at(1, step), at(1, step + 1)], [points.length - 1, at(rings - 1, step + 1), at(rings - 1, step)]);
    for (let ring = 1; ring < rings - 1; ring += 1) faces.push([at(ring, step), at(ring + 1, step), at(ring + 1, step + 1), at(ring, step + 1)]);
  }
  return { points, faces };
}
function finish(work: Generator<number, Mesh>): { base: Mesh; shares: number[] } {
  const shares: number[] = [];
  for (;;) {
    const { done, value } = work.next();
    if (done) return { base: value, shares };
    shares.push(value);
  }
}

it("reduces a fine model to one that hands can fold, and says how far it is", () => {
  const raw = wavy(42);
  expect(trianglesIn(raw)).toBeGreaterThan(6000);
  const { base, shares } = finish(foldable(raw));
  expect(trianglesIn(base)).toBeLessThanOrEqual(maxFaces);
  expect(shares.length).toBeGreaterThan(3);
  shares.forEach((share, i) => {
    expect(share).toBeGreaterThanOrEqual(i ? shares[i - 1] : 0);
    expect(share).toBeLessThanOrEqual(1);
  });
  const shape = ownShape("Wave", base);
  expect(trianglesIn(shape.mesh)).toBeLessThanOrEqual(detail.usual);
  // Every amount of detail is still a closed body.
  for (const most of [12, 13, 40, 97, 250]) {
    const less = reduced(base, most);
    expect(trianglesIn(less)).toBeLessThanOrEqual(most);
    expect(solidOf(less).edges.every(({ sides }) => sides.length === 2)).toBe(true);
  }
  expect(reduced(base, 5000)).toBe(base);
});

it("takes a simple model as it is", () => {
  const { base, shares } = finish(foldable(meshOf({ kind: "shape", id: "cube" })));
  expect([base.faces.length, base.points.length, shares.length]).toEqual([6, 8, 0]);
  const shape = ownShape("Box", base);
  expect(shape.mesh).toBe(shape.base);
});

it("refuses what cannot become a body", () => {
  const flat: Mesh = { points: [[0, 0, 0], [1, 0, 0], [0, 0, 1]], faces: [[0, 1, 2]] };
  expect(() => finish(foldable(flat))).toThrow(ModelError);
  expect(() => finish(foldable({ points: [], faces: [] }))).toThrow(ModelError);
});

it("lets nothing through that could not be drawn afterwards", () => {
  // A prism with one corner in the wrong place: a body that runs through itself.
  const damaged: Mesh = {
    points: [[-20.2, 90, 27.8], [32.7, 0, 10.6], [0, 0, 34.4], [-32.7, 0, 10.6], [-20.2, 0, -27.8], [20.2, 0, -27.8], [32.7, 34.4, -45], [52.9, 55.6, -17.2], [52.9, 34.4, 17.2], [-32.7, 34.4, -45], [0, 55.6, -55.6], [-52.9, 34.4, 17.2], [-52.9, 55.6, -17.2], [0, 34.4, 55.6], [-32.7, 55.6, 45], [32.7, 55.6, 45], [0, 90, -34.4], [32.7, 90, -10.6], [-32.7, 90, -10.6], [-20.2, 90, 27.8], [20.2, 90, 27.8]],
    faces: [[0, 1, 2, 3, 4], [0, 4, 5, 6, 7], [8, 9, 5, 4, 3], [10, 11, 8, 3, 2], [1, 12, 13, 10, 2], [7, 14, 12, 1, 0], [9, 15, 16, 6, 5], [11, 17, 15, 9, 8], [13, 18, 17, 11, 10], [6, 16, 19, 14, 7], [17, 18, 19, 16, 15], [14, 19, 18, 13, 12]],
  };
  const { base } = finish(foldable(damaged));
  for (const most of [12, 20, 30, 40]) expect(solidFor({ ...ownShape("Dented", base), mesh: reduced(base, most) }).faces.length).toBeGreaterThan(3);
});

it("does not lay a thin plate flat, where it would be too low for paper", () => {
  const { points, faces } = meshOf({ kind: "shape", id: "cube" });
  const plate = ownShape("Plate", finish(foldable({ points: points.map(([x, y, z]): Vec => [x, y, z / 100]), faces })).base);
  expect(() => tip(plate, "forwards")).toThrow(ModelError);
  expect(solidFor(tip(plate, "sideways")).faces).toHaveLength(6);
});

it("tips a model over, and after four times it stands as before", () => {
  const long = ownShape("Tower", finish(foldable(meshOf({ kind: "shape", id: "pencil" }))).base);
  const heightOf = ({ mesh }: { mesh: Mesh }) => boxOf(mesh.points.map(([x, y]) => [x, y])).h;
  for (const way of ["forwards", "sideways"] as const) {
    const lying = tip(long, way);
    expect(heightOf(lying)).toBeLessThan(heightOf(long) * 0.6);
    const back = tip(tip(tip(lying, way), way), way);
    back.mesh.points.forEach((point, i) => point.forEach((value, axis) => expect(value).toBeCloseTo(long.mesh.points[i][axis], 9)));
  }
});
