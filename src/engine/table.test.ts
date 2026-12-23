import { expect, it } from "vitest";
import { build, firstDesign, withShape } from "./design";
import { stepMarks, stepScene } from "./guide";
import { shapes } from "./solids";
import { edgeSeen, tableScene } from "./table";
import { areaOf, contains, type Point, through, type Vec } from "./vec";

const modelOf = (id: string, height = 80) => build({ ...withShape(firstDesign, { kind: "shape", id }), height });
const view = { yaw: 32, pitch: 27 };

it("opens to exactly the net that is printed", () => {
  for (const { id } of shapes) {
    const model = build({ ...modelOf(id).design, split: false, paper: "A3" });
    const page = model.layout.pages[0];
    if (model.layout.pages.length > 1) continue;
    const { seen, view: now } = tableScene(model, { open: 1, view, climb: true });
    expect(now.yaw).toBeCloseTo(0, 6);
    expect(now.pitch).toBeCloseTo(90, 6);
    for (const { key, shape, front } of seen) {
      if (key[0] !== "f") continue;
      expect(front).toBe(true);
      const { poly, part } = model.net.faces[Number(key.slice(1))];
      const at = page.placements.find((one) => one.part === part)?.at;
      if (!at) throw new Error("not on the sheet");
      shape.forEach(([x, y], i) => {
        const [px, py] = through(at, poly[i]);
        expect(x).toBeCloseTo(px - page.w / 2, 4);
        expect(y).toBeCloseTo(py - page.h / 2, 4);
      });
    }
  }
});

it("lays the parts of taped sheets beside each other", () => {
  const box = (from: number): Vec[] => [0, 1].flatMap((y) => ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([x, z]): Vec => [from + x, y, z]));
  const sides = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const mesh = { points: [...box(0), ...box(3)], faces: [...sides, ...sides.map((side) => side.map((corner) => corner + 8))] };
  const model = build({ ...withShape(firstDesign, { kind: "own", name: "Two boxes", mesh, base: mesh }), height: 150, split: false });
  expect(model.layout.taped).toBe(true);
  const { seen } = tableScene(model, { open: 1, view, climb: true });
  const faces = seen.filter(({ key }) => key[0] === "f");
  expect(faces).toHaveLength(12);
  for (const { key, shape } of faces) {
    const middle: Point = [shape.reduce((sum, [x]) => sum + x, 0) / 4, shape.reduce((sum, [, y]) => sum + y, 0) / 4];
    expect(faces.filter((other) => contains(other.shape, middle)).map((other) => other.key)).toEqual([key]);
  }
});

it("shows only the outside of a closed model", () => {
  for (const { id } of shapes) {
    const model = modelOf(id);
    const closed = tableScene(model, { open: 0, view, climb: false, turned: 0 }).seen;
    expect(closed.every(({ front }) => front)).toBe(true);
    // A hair open, the far side is drawn as well. It must never end up on top.
    const all = tableScene(model, { open: 0.0021, view, climb: false, turned: 0 }).seen.filter(({ key }) => key[0] === "f");
    expect(all.length).toBeGreaterThan(closed.length);
    for (const { shape } of all) {
      const middle: Point = [shape.reduce((sum, [x]) => sum + x, 0) / shape.length, shape.reduce((sum, [, y]) => sum + y, 0) / shape.length];
      if (areaOf(shape) < 4 || !contains(shape, middle)) continue;
      const [top, same] = [all, closed].map((list) => list.filter((one) => contains(one.shape, middle)).pop());
      expect(top?.front).toBe(true);
      expect(same?.key).toBe(top?.key);
    }
  }
});

it("never lifts the model off the table or sinks it", () => {
  const model = modelOf("whale");
  for (const open of [0, 0.2, 0.5, 0.8, 1]) {
    const { frames } = tableScene(model, { open, view, climb: true });
    const heights = model.net.faces.flatMap(({ id, poly }) => poly.map(([x, y]) => frames[id].o[1] + frames[id].u[1] * x + frames[id].d[1] * y));
    expect(Math.min(...heights)).toBeGreaterThan(-1e-6);
    // Tabs may hang a little lower than the faces.
    expect(Math.min(...heights)).toBeLessThan(6);
  }
});

it("brings the two edges of a seam together when the model closes", () => {
  const model = modelOf("dodecahedron");
  const scene = tableScene(model, { open: 0, view, climb: false });
  for (const { ends } of model.net.seams) {
    const [[a, b], [c, d]] = ends.map((end) => edgeSeen(scene, end));
    expect(Math.hypot(a[0] - d[0], a[1] - d[1])).toBeLessThan(1e-3);
    expect(Math.hypot(b[0] - c[0], b[1] - c[1])).toBeLessThan(1e-3);
  }
});

it("closes the seam of every step of the guide, and only draws numbers", () => {
  for (const id of ["globe", "house", "whale", "star"]) {
    for (const height of [80, 260]) {
      const model = modelOf(id, height);
      model.net.steps.forEach((_, step) => {
        const { edges } = stepScene(model, step, 1);
        const [[a, b], [c, d]] = edges;
        expect(Math.hypot(a[0] - d[0], a[1] - d[1]) + Math.hypot(b[0] - c[0], b[1] - c[1])).toBeLessThan(0.01 * height);
      });
      const text = JSON.stringify(stepMarks(model, 1, 0.4, { w: 90, h: 70 }));
      expect(text).not.toMatch(/NaN|null,null|Infinity/);
    }
  }
});
