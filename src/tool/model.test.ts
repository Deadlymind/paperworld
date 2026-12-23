import { it, expect } from "vitest";
import { collection, create, unfold, readOBJ, overlap, fitHeight, ringSides } from "./model";
import { faceAt, layout, net, project, tiles } from "./paper";

for (const name of collection)
  it("unfolds " + name + " without overlaps", () => {
    const mesh = create(name);
    const { model, faces, missing } = unfold(mesh, 72, ["#aaa"], 5, true);
    expect(missing).toBe(0);
    expect(model).toHaveLength(mesh.sides.length);
    for (let i = 0; i < faces.length; i++)
      expect(
        faces.slice(i + 1).some((other) => overlap(faces[i].poly, other.poly)),
      ).toBe(false);
    for (const f of model) {
      const [a, b] = f.poly,
        [u, v] = f.world;
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(
        Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]),
      );
    }
    expect(net(faces).svg).not.toMatch(/NaN|Infinity/);
  });
it("accepts triangulated OBJ and rejects broken files", () => {
  expect(() => readOBJ("v 1 nope 3")).toThrow();
  const tet = readOBJ(
    "v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 2 3\nf 1 2 4\nf 2 3 4\nf -2 -4 -1",
  );
  expect(unfold(tet, 60, ["#ccc"], 5, false).model.length).toBe(4);
});

it("scales only referenced OBJ vertices and rejects folded-flat or repeated polygons", () => {
  const raw = "v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nv 0 100 0\nf 1 2 3\nf 1 2 4\nf 2 3 4\nf 3 1 4";
  const build = (data: string) => unfold(readOBJ(data), 75, ["white"], 0, false);
  const ys = build(raw).model.flatMap(f => f.world.map(v => v[1]));
  expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(75);
  expect(() => build(raw.replace("v 0 0 1", "v 1 1 0"))).toThrow();
  expect(() => build(raw.replace("f 1 2 3", "f 1 2 3 1 2 3"))).toThrow();
});

it("unfolds the full range of side counts with one score per joined edge", () => {
  for (const name of Object.keys(ringSides)) {
    for (let n = name === "Lantern" ? 5 : 3; n <= 10; n++) {
      const {faces, model} = unfold(create(name, n), 72, ["white"], 5, true);
      expect(model).toHaveLength(name === "Crystal" ? n*3 :
        name === "Lantern" ? n*4 : name === "Spindle" ? n*2 :
        name === "Pyramid" ? n+1 : name === "Diamond" ? n*2+1 : n+2);
      const scores = net(faces).svg.match(/<path d="([^"]*)" stroke="#365aac"/)?.[1];
      expect(scores?.match(/M/g)).toHaveLength(faces.length - 1);
    }
  }
});

it("saves a sheet by rotating without scaling and picks the correct face in that view", () => {
  const {faces, model} = unfold(create("Pyramid"), 72, ["white"], 5, false);
  const plain = net(faces);
  const {rows, cols} = tiles(plain.w, plain.h, "a4");
  expect(rows*cols).toBeGreaterThan(1);
  const result = layout(faces, "a4");
  expect(result.sheets).toBe(1);
  const a = result.angle * Math.PI / 180;
  model.forEach(({poly}, i) => {
    const x = poly.reduce((sum,p) => sum + p[0], 0) / poly.length;
    const y = poly.reduce((sum,p) => sum + p[1], 0) / poly.length;
    expect(faceAt(faces, result.angle, x*Math.cos(a)-y*Math.sin(a), x*Math.sin(a)+y*Math.cos(a))).toBe(i);
  });
});

it("fits a smaller cube on a single sheet including glue tabs", () => {
  const mesh = create("Cube");
  for (const size of ["letter", "a4"]) {
    const h = fitHeight(mesh, 125, 10, size);
    expect(h).toBeGreaterThanOrEqual(35);
    const {faces} = unfold(mesh, h!, ["white"], 10, false);
    expect(layout(faces, size).sheets).toBe(1);
  }
});

it("skips empty corner tiles on large patterns", () => {
  const {faces} = unfold(create("Diamond"), 125, ["white"], 5, false);
  const {w, h, pages} = net(faces, true, "a4");
  const {cols, rows} = tiles(w, h, "a4");
  expect(pages.size).toBeLessThan(cols * rows);
  expect(pages.size).toBeGreaterThan(1);
});

it("keeps labels safe and printable in ink saver mode without altering the 3D palette", () => {
  const {faces, model} = unfold(create("Cube"), 60, ["#eeeeee"], 5, true,
    { 1: { fill:"#112233", text:'R&D <gift>\uD800' } });
  const paper = net(faces, false, "letter", true);
  expect(paper.svg).toContain("R&#38;D &#60;gift&#62;</text>");
  expect(paper.svg).not.toMatch(/#112233|#eeeeee|stroke-dasharray/);
  expect(project(model, 0, 0)).toContain("#112233");
  expect(model[1].art).toContain("R&#38;D");
  expect(model[0].art).toBe("");
});

it("keeps an own model upright, and no mirror image of itself", () => {
  // One corner of a box, 1 to the right, 2 up and 3 towards us. Its first face is the back.
  const [back] = unfold(readOBJ("v 0 0 0\nv 1 0 0\nv 0 2 0\nv 0 0 3\nf 1 2 3\nf 1 2 4\nf 1 3 4\nf 2 3 4"), 60, ["white"], 0, false).model;
  const least = (of: (v: number[]) => number) => back.world.reduce((best, v, i) => (of(v) < of(back.world[best]) ? i : best), 0);
  const [corner, right, top] = [least(([x, y]) => x - y), least(([x]) => -x), least(([, y]) => y)];
  expect(new Set([corner, right, top]).size).toBe(3);
  const [o, a, b] = [corner, right, top].map((i) => back.poly[i]);
  expect(Math.hypot(a[0] - o[0], a[1] - o[1])).toBeCloseTo(30);
  expect(Math.hypot(b[0] - o[0], b[1] - o[1])).toBeCloseTo(60);
  // Seen from behind with the top up, what was on the right is on the left. The printed side is the outside.
  expect((b[0] - o[0]) * (a[1] - o[1]) - (b[1] - o[1]) * (a[0] - o[0])).toBeLessThan(0);
});
