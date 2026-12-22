import { expect, it } from "vitest";
import { readModel, readOBJ, readSTL, writeOBJ, writeSTL } from "./files";
import { solidOf } from "./mesh";
import { ModelError } from "./skin";
import { shapes, solidFor } from "./solids";

const tetra = "v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 3 1 4\n";

it("reads what other programs write into an OBJ file", () => {
  const { points, faces } = readOBJ(`# made up\r\nmtllib none.mtl\r\no thing\r\nv 0 0 0 1.0\r\nv  1.5e0 0 0\r\nv 0 1 0 # top\r\nv 0 0 1\r\nvn 0 0 1\r\nvt 0 0\r\ns off\r\nf 1/1/1 3/1/1 2/1/1\r\nf 1//1 2//1 4//1\r\nf 2 3 \\\r\n4\r\nf -2 -4 -1\r\n`);
  expect(points).toHaveLength(4);
  expect(points[1]).toEqual([1.5, 0, 0]);
  expect(faces).toEqual([[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]]);
});

it("names the line that is wrong", () => {
  const broken: [string, RegExp, number][] = [
    ["v 0 0 0\nv 1 nope 3", /without a valid position/, 2],
    ["v 0 0 0\nv 1 0", /without a valid position/, 2],
    ["v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 9", /does not exist/, 4],
    ["v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 0", /does not exist/, 4],
    ["v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3 1 2 3", /not a proper polygon/, 4],
    ["v 0 0 0\nv 1 0 0\nf 1 2", /not a proper polygon/, 3],
  ];
  for (const [text, message, line] of broken) {
    try {
      readOBJ(text);
      throw new Error("was accepted");
    } catch (error) {
      expect(error).toBeInstanceOf(ModelError);
      expect((error as ModelError).message).toMatch(message);
      expect((error as ModelError).values).toEqual({ line });
    }
  }
  expect(() => readOBJ("just a letter to a friend")).toThrow(/no faces/);
});

it("brings every shape through OBJ and STL without losing a face", () => {
  for (const { id } of shapes) {
    const solid = solidFor({ kind: "shape", id });
    const viaOBJ = solidOf(readOBJ(writeOBJ(solid, 80, "a paper   thing")));
    const viaSTL = solidOf(readSTL(writeSTL(solid, 80)));
    for (const back of [viaOBJ, viaSTL]) {
      expect(back.faces).toHaveLength(solid.faces.length);
      expect(back.edges).toHaveLength(solid.edges.length);
      solid.spread.forEach((value, axis) => {
        expect(back.spread[axis]).toBeCloseTo(value, 3);
      });
    }
  }
});

it("writes millimetres, standing on the ground", () => {
  const cube = solidFor({ kind: "shape", id: "cube" });
  const { points } = readOBJ(writeOBJ(cube, 50, "Cube"));
  expect(Math.min(...points.map(([, y]) => y))).toBeCloseTo(0, 3);
  expect(Math.max(...points.map(([, y]) => y))).toBeCloseTo(50, 3);
  const stl = new DataView(writeSTL(cube, 50));
  expect(stl.byteLength).toBe(84 + 50 * 12);
  expect(stl.getUint32(80, true)).toBe(12);
  // In STL files z is up.
  const heights = Array.from({ length: 36 }, (_, i) => stl.getFloat32(84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12 + 8, true));
  expect(Math.min(...heights)).toBeCloseTo(0, 3);
  expect(Math.max(...heights)).toBeCloseTo(50, 3);
});

it("reads STL as text too, with z up", () => {
  const { points } = readOBJ(tetra);
  const { faces } = readOBJ(tetra);
  const text = `solid thing\n${faces.map((face) => `facet normal 0 0 0\nouter loop\n${face.map((id) => `vertex ${points[id].join(" ")}`).join("\n")}\nendloop\nendfacet`).join("\n")}\nendsolid thing`;
  const mesh = readSTL(new TextEncoder().encode(text).buffer);
  expect(mesh.faces).toHaveLength(4);
  expect(Math.max(...mesh.points.map(([, y]) => y))).toBe(1);
  expect(solidOf(mesh).faces).toHaveLength(4);
  expect(() => readSTL(new TextEncoder().encode(text.replace(/vertex[^\n]*\n/, "")).buffer)).toThrow(/not a complete STL/);
  expect(() => readSTL(new TextEncoder().encode("%PDF-1.7 something else entirely").buffer)).toThrow(/not a complete STL/);
  expect(() => readSTL(new TextEncoder().encode("solid nothing\nendsolid").buffer)).toThrow(/no faces/);
});

it("tells the kind of file by its content when the name does not say it", async () => {
  expect((await readModel(new File([tetra], "model.txt"))).faces).toHaveLength(4);
  expect((await readModel(new File([writeSTL(solidFor({ kind: "shape", id: "cube" }), 10)], "blob"))).faces).toHaveLength(12);
  await expect(readModel(new File([], "empty.obj"))).rejects.toThrow(/empty/);
  await expect(readModel(new File([new Uint8Array(300)], "noise.bin"))).rejects.toThrow(/not a complete STL/);
});
