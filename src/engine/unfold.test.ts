import { describe, expect, it } from "vitest";
import { far } from "./exact";
import { finished, lift, pose } from "./fold";
import { isFlat, type Solid } from "./mesh";
import { type ShapeRef, shapes, solidFor } from "./solids";
import { type Net, paperIn, plansFor, unfold } from "./unfold";
import { areaOf, overlaps, type Vec } from "./vec";

const height = 72;
const netOf = (solid: Solid, tab = 5): Net => unfold(solid, { height, tab, plan: plansFor(solid)[0] });
const between = (a: Vec, b: Vec) => far(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Everything that has to hold for paper that is cut, folded and glued. `slack` is in millimetres. */
function check(solid: Solid, net: Net, slack = 1e-3) {
  expect(net.faces).toHaveLength(solid.faces.length);
  expect(net.parts.flatMap((part) => part.faces).sort((a, b) => a - b)).toEqual(solid.faces.map((_, id) => id));
  // One fold for every face that hangs on another, and every other edge is glued.
  expect(net.folds).toHaveLength(solid.faces.length - net.parts.length);
  expect(net.seams.length + net.folds.length + net.rims.length).toBe(solid.edges.length);

  let [stretched, clash] = [0, 0];
  for (const { id, poly } of net.faces) {
    poly.forEach((a, side) => {
      const b = poly[(side + 1) % poly.length];
      stretched = Math.max(stretched, Math.abs(far(b[0] - a[0], b[1] - a[1]) - solid.edges[solid.sides[id][side]].length * height));
    });
  }
  expect(stretched).toBeLessThan(slack);

  const pieces = [...net.faces.flatMap(({ part, pieces: all }) => all.map((poly) => ({ part, poly }))), ...net.tabs.map(({ face, poly }) => ({ part: net.faces[face].part, poly }))];
  pieces.forEach((one, i) => {
    for (const other of pieces.slice(i + 1)) if (one.part === other.part && overlaps(one.poly, other.poly, 0.06)) clash += 1;
  });
  expect(clash).toBe(0);

  // Folded all the way, every corner is where the model has it, so every seam closes.
  const frames = pose(net, finished(solid, net), () => 1);
  let gap = 0;
  solid.faces.forEach((face, id) => {
    face.forEach((corner, i) => {
      const [x, y, z] = solid.points[corner];
      gap = Math.max(gap, between(lift(frames[id], net.faces[id].poly[i]), [x * height, (y + 0.5) * height, z * height]));
    });
  });
  expect(gap).toBeLessThan(slack);
}

describe("every shape", () => {
  it.each(shapes.map(({ id }) => id))("unfolds %s and closes again", (id) => {
    const solid = solidFor({ kind: "shape", id });
    const net = netOf(solid);
    check(solid, net);
    expect(net.parts).toHaveLength(1);
    expect(net.rims).toHaveLength(0);
  });

  it("unfolds with every number of sides", () => {
    for (const { id, sides } of shapes) {
      if (!sides) continue;
      for (let count = sides[1]; count <= sides[2]; count += 1) {
        const solid = solidFor({ kind: "shape", id, sides: count });
        check(solid, netOf(solid));
      }
    }
  });
});

it("unfolds rocks and gems of any number", () => {
  const some: ShapeRef[] = [1, 42, 4711, 9999].flatMap((seed) => [
    { kind: "rock", seed, detail: 8 },
    { kind: "rock", seed, detail: 24 },
    { kind: "gem", seed, detail: 5 },
    { kind: "gem", seed, detail: 9 },
  ]);
  for (const shape of some) {
    const solid = solidFor(shape);
    // Triangles that are almost in one plane become one face. That may cost less than the thickness of thin card.
    check(solid, netOf(solid), 0.2);
  }
});

it("gives almost every seam a tab, and none that is wider than asked", () => {
  for (const { id } of shapes) {
    const net = netOf(solidFor({ kind: "shape", id }), 6);
    const bare = net.seams.filter((seam) => !seam.tab).length;
    expect(bare / net.seams.length).toBeLessThan(0.2);
    for (const { poly: [a, b, , d] } of net.tabs) {
      const deep = Math.abs((d[0] - a[0]) * (b[1] - a[1]) - (d[1] - a[1]) * (b[0] - a[0])) / far(d[0] - a[0], d[1] - a[1]);
      expect(deep).toBeLessThan(6.001);
    }
  }
  expect(netOf(solidFor({ kind: "shape", id: "cube" }), 0).tabs).toHaveLength(0);
});

it("numbers the seams in the order of gluing and folds every line on the way", () => {
  for (const { id } of shapes) {
    const net = netOf(solidFor({ kind: "shape", id }));
    expect(net.seams.map(({ number }) => number)).toEqual(net.seams.map((_, i) => i + 1));
    expect(net.steps.map(({ seam }) => seam)).toEqual(net.seams.map((_, i) => i));
    const folds = net.steps.flatMap((step) => step.folds);
    // No line is folded twice, and none that bends is forgotten.
    expect(new Set(folds).size).toBe(folds.length);
    expect(folds.length).toBe(net.folds.length);
    // The first seam needs at least one fold; a seam never waits for a fold that comes later.
    const done = new Set<number>();
    for (const { seam, folds: now } of net.steps) {
      for (const fold of now) done.add(fold);
      const [one, two] = net.seams[seam].ends.map(({ face }) => {
        const path: number[] = [];
        for (let at = net.faces[face].fold; at !== null; at = net.faces[net.folds[at].parent.face].fold) path.push(at);
        return path;
      });
      const between = [...one.filter((fold) => !two.includes(fold)), ...two.filter((fold) => !one.includes(fold))];
      expect(between.every((fold) => done.has(fold))).toBe(true);
    }
  }
});

it("keeps neighbours in one plane in one piece", () => {
  // A box whose sides are cut into triangles that must not be folded.
  const solid = solidFor({ kind: "own", name: "box", mesh: box, base: box });
  expect(solid.faces).toHaveLength(6);
  expect(solid.edges.some(isFlat)).toBe(false);
  check(solid, netOf(solid));
});
const box = {
  points: [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0], [0, 0, 1], [2, 0, 1], [2, 1, 1], [0, 1, 1]] as Vec[],
  faces: [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [3, 0, 4], [3, 4, 7]],
};

it("knows how much paper is in the model", () => {
  const cube = netOf(solidFor({ kind: "shape", id: "cube" }), 0);
  expect(paperIn(cube)).toBeCloseTo(6 * height * height, 3);
  expect(areaOf(cube.faces[0].poly)).toBeCloseTo(height * height, 3);
});
