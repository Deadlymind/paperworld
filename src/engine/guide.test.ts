import { expect, it } from "vitest";
import { build, firstDesign, type Model, withShape } from "./design";
import { stepScene } from "./guide";
import type { Mesh } from "./skin";
import type { ShapeRef } from "./solids";
import { bends, type Net } from "./unfold";
import type { Vec } from "./vec";

const modelOf = (shape: ShapeRef, height: number): Model => build({ ...withShape(firstDesign, shape), height });
const own = (mesh: Mesh): ShapeRef => ({ kind: "own", name: "Own", mesh, base: mesh });
/** Models that are too large for one sheet of A4, so they are cut into parts. */
const large = [["globe", 200], ["heart", 200], ["house", 90], ["whale", 200], ["dodecahedron", 200]] as const;
const partOf = (net: Net, face: number): number => net.faces[face].part;

it("adds one part after the other, and names every line to fold exactly once", () => {
  for (const [id, height] of large) {
    const { net } = modelOf({ kind: "shape", id }, height);
    expect(net.parts.length, id).toBeGreaterThan(1);
    // Nothing but the first part is in hand at the start, and n pieces need n − 1 joints to become one.
    const hand = new Set([0]);
    const joints = net.steps.filter(({ joins }) => joins === "parts");
    expect(joints, id).toHaveLength(net.parts.length - 1);
    for (const { seam } of joints) {
      const fresh = net.seams[seam].ends.map(({ face }) => partOf(net, face)).filter((part) => !hand.has(part));
      expect(fresh, id).toHaveLength(1);
      hand.add(fresh[0]);
    }
    const told = net.steps.flatMap(({ folds }) => folds).filter((fold) => bends(net.folds[fold]));
    expect(told.sort((a, b) => a - b), id).toEqual(net.folds.flatMap((fold, index) => (bends(fold) ? [index] : [])));
  }
});

it("closes every edge with the folds that were made so far, also between two parts", () => {
  for (const [id, height] of large) {
    const model = modelOf({ kind: "shape", id }, height);
    model.net.steps.forEach((_, step) => {
      // From two sides, so that they cannot meet in the picture only.
      for (const view of [{ yaw: 20, pitch: 25 }, { yaw: 110, pitch: 10 }]) {
        const [[a, b], [c, d]] = stepScene(model, step, 1, view).edges;
        const gap = Math.max(Math.hypot(a[0] - d[0], a[1] - d[1]), Math.hypot(b[0] - c[0], b[1] - c[1]));
        expect(gap, `${id}, step ${step + 1}`).toBeLessThan(0.01);
      }
    });
  }
});

it("shows only the parts that are in hand", () => {
  for (const [id, height] of large) {
    const model = modelOf({ kind: "shape", id }, height);
    const { net } = model;
    net.steps.forEach(({ seam }, step) => {
      const meeting = net.seams[seam].ends.map(({ face }) => partOf(net, face));
      const hand = new Set(meeting);
      const joints = net.steps.slice(0, step + 1).filter(({ joins }) => joins === "parts").map((one) => net.seams[one.seam].ends.map(({ face }) => partOf(net, face)));
      for (let round = 0; round < net.parts.length; round += 1) for (const [a, b] of joints) if (hand.has(a) || hand.has(b)) hand.add(a).add(b);
      const shown = new Set(stepScene(model, step, 0.5).seen.filter(({ key }) => key[0] === "f").map(({ key }) => partOf(net, Number(key.slice(1)))));
      expect([...shown].filter((part) => !hand.has(part)), `${id}, step ${step + 1}`).toEqual([]);
      expect(meeting.every((part) => shown.has(part)), `${id}, step ${step + 1}`).toBe(true);
    });
  }
});

it("ends with the whole model, also when it is made of two bodies", () => {
  const box = (from: number): Vec[] => [0, 1].flatMap((y) => ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([x, z]): Vec => [from + x, y, z]));
  const sides = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const model = modelOf(own({ points: [...box(0), ...box(3)], faces: [...sides, ...sides.map((side) => side.map((corner) => corner + 8))] }), 60);
  // Seen from a corner, every box shows three sides.
  expect(stepScene(model, model.net.steps.length, 1, { yaw: 30, pitch: 25 }).seen).toHaveLength(6);
});

it("shows a folded strip that has no edge to glue", () => {
  const points = [0, 1, 2, 3, 4].flatMap((x) => [0, 2].map((z): Vec => [x, (x % 2) * 0.6, z]));
  const model = modelOf(own({ points, faces: [0, 2, 4, 6].map((at) => [at, at + 1, at + 3, at + 2]) }), 30);
  expect([model.net.folds.length, model.net.steps.length]).toEqual([3, 0]);
  const { seen, edges } = stepScene(model, 0, 1);
  expect([seen.length, edges.length]).toEqual([4, 0]);
});
