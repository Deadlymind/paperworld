import { expect, it } from "vitest";
import { build, firstDesign, type Model, withShape } from "./design";
import { inScene, nothing, onSheet, pagesWith, partnersAt } from "./hit";
import type { Side } from "./unfold";
import { shapes } from "./solids";
import { edgeSeen, tableScene } from "./table";
import { type Point, through } from "./vec";

const modelOf = (id: string, height = 80): Model => build({ ...withShape(firstDesign, { kind: "shape", id }), height });
const between = ([a, b]: readonly [Point, Point] | readonly Point[]): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const middle = (points: readonly Point[]): Point => [points.reduce((sum, [x]) => sum + x, 0) / points.length, points.reduce((sum, [, y]) => sum + y, 0) / points.length];
/** Where the middle of a side is printed: number of the sheet and place on it. */
function printed(model: Model, side: Side): [number, Point] {
  const [page] = pagesWith(model, side);
  const at = model.layout.pages[page].placements.find(({ part }) => part === model.net.faces[side.face].part)?.at;
  if (!at) throw new Error("not on this sheet");
  return [page, through(at, between([side.a, side.b]))];
}

it("finds faces and edges of the folded model", () => {
  const model = modelOf("cube");
  const scene = tableScene(model, { open: 0, view: { yaw: 30, pitch: 25 }, climb: false, turned: 0 });
  expect(scene.seen).toHaveLength(3);
  for (const { key, shape } of scene.seen) {
    const face = Number(key.slice(1));
    expect(inScene(model, scene.seen, middle(shape), 3)).toEqual({ face, edge: null });
    shape.forEach((corner, side) => {
      const found = inScene(model, scene.seen, between([corner, shape[(side + 1) % shape.length]]), 3);
      expect(found.edge).toBe(model.solid.sides[face][side]);
    });
  }
  expect(inScene(model, scene.seen, [500, 500], 3)).toEqual(nothing);
});

it("lights the same edge on the model and at both of its places on paper", () => {
  for (const { id } of shapes) {
    const model = modelOf(id, 140);
    for (const seam of model.net.seams) {
      const partners = partnersAt(model, seam.edge);
      expect(partners?.number).toBe(seam.number);
      expect(partners?.ends).toHaveLength(2);
      for (const end of partners?.ends ?? []) {
        const [page, at] = printed(model, end);
        expect(onSheet(model, page, at, 2).edge).toBe(seam.edge);
      }
    }
  }
});

it("knows folds, and says nothing between two faces in one plane", () => {
  const model = modelOf("house");
  for (const fold of model.net.folds) {
    const found = partnersAt(model, fold.edge);
    if (Math.abs(fold.angle) < 0.009) expect(found).toBeUndefined();
    else expect([found?.kind, found?.number, found?.ends.length]).toEqual(["fold", null, 2]);
  }
  expect(partnersAt(model, 9999)).toBeUndefined();
});

it("finds the white tabs of an open model", () => {
  const model = modelOf("cube");
  const scene = tableScene(model, { open: 1, view: { yaw: 0, pitch: 27 }, climb: true });
  for (const { key, shape } of scene.seen.filter(({ key }) => key[0] === "t")) {
    expect(inScene(model, scene.seen, middle(shape), 1)).toEqual({ face: null, edge: model.net.seams[Number(key.slice(1))].edge });
  }
  // Flat on the table, both places of a seam are apart.
  const [first] = model.net.seams;
  const [one, other] = first.ends.map((end) => between(edgeSeen(scene, end)));
  expect(Math.abs(one[0] - other[0]) + Math.abs(one[1] - other[1])).toBeGreaterThan(1);
});

it("finds nothing in the white strip of a sheet that is laid on the one before it", () => {
  const model = build({ ...modelOf("cube", 200).design, split: false });
  const { pages } = model.layout;
  let shared = 0;
  pages.forEach(({ w, h, tile }, index) => {
    const before = pages.findIndex((page) => tile && page.tile?.row === tile.row && page.tile.column === tile.column - 1);
    if (before < 0) return;
    for (let y = 20; y < h - 20; y += 10) {
      // The print starts 8 mm from the edge and the sheets share 8 mm of it, so the line to cut along is 12 mm from the edge.
      expect(onSheet(model, index, [10, y], 1)).toEqual(nothing);
      const { face } = onSheet(model, index, [14, y], 1);
      // The same place of the net on the sheet before: there it counts from the other side.
      const under = onSheet(model, before, [w - 16 + 2, y], 1);
      if (face === null || under.edge !== null) continue;
      expect(under.face).toBe(face);
      shared += 1;
    }
  });
  expect(shared).toBeGreaterThan(5);
});

it("tells on which of several sheets an edge is", () => {
  const model = modelOf("whale", 220);
  expect(model.layout.pages.length).toBeGreaterThan(2);
  const pages = new Set(model.net.seams.flatMap(({ ends }) => ends.flatMap((end) => pagesWith(model, end))));
  expect(pages.size).toBe(model.layout.pages.length);
  const taped = build({ ...model.design, split: false });
  expect(taped.layout.taped).toBe(true);
  // In the strip where two sheets lie over each other, an edge is printed twice.
  for (const { ends } of taped.net.seams) for (const end of ends) expect(pagesWith(taped, end).length).toBeGreaterThan(0);
});
