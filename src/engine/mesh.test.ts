import { expect, it } from "vitest";
import { readOBJ } from "./files";
import { solidOf } from "./mesh";
import { ModelError } from "./skin";
import { shapes, solidFor } from "./solids";
import { cross, dot, sub, type Vec } from "./vec";

const corner = "v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\n";
const messageOf = (make: () => unknown): string => {
  try {
    make();
  } catch (error) {
    if (error instanceof ModelError) return error.message;
    throw error;
  }
  return "";
};

it("turns faces that point inwards, whatever order the file has them in", () => {
  const solid = solidOf(readOBJ(`${corner}f 1 2 3\nf 1 2 4\nf 2 3 4\nf -2 -4 -1`));
  expect(solid.faces).toHaveLength(4);
  let volume = 0;
  for (const face of solid.faces) {
    const [a, b, c] = face.map((id) => solid.points[id]);
    volume += dot(a, cross(b, c)) / 6;
  }
  expect(volume).toBeGreaterThan(0);
  // One corner of a cube: all of its edges fold away from the reader.
  expect(solid.edges.every((edge) => edge.angle > 0)).toBe(true);
});

it("measures only the points that a face uses", () => {
  const solid = solidOf(readOBJ(`${corner}v 0 100 0\nf 1 2 3\nf 1 2 4\nf 2 3 4\nf 3 1 4`));
  const heights = solid.points.map(([, y]) => y);
  expect(Math.max(...heights) - Math.min(...heights)).toBeCloseTo(1, 9);
  expect(solid.points).toHaveLength(4);
});

it("joins the triangles of a flat side and drops corners that do nothing", () => {
  // A cube with a needless corner in the middle of one edge.
  const cube = readOBJ("v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 0 1\nv 1 0 1\nv 1 1 1\nv 0 1 1\nv 0.5 0 0\nf 1 4 3 2 9\nf 5 6 7 8\nf 1 9 2 6 5\nf 3 4 8 7\nf 2 3 7 6\nf 4 1 5 8");
  const solid = solidOf(cube);
  expect(solid.faces).toHaveLength(6);
  expect(solid.faces.every((face) => face.length === 4)).toBe(true);
  expect(solid.edges).toHaveLength(12);
});

it("cuts a bent face into flat ones", () => {
  // Four corners that do not lie in one plane, closed by a base.
  const solid = solidOf(readOBJ("v 0 0 0\nv 1 0 0\nv 1 0 1\nv 0 0 1\nv 0 1 0\nv 1 0.4 0\nv 1 1 1\nv 0 0.4 1\nf 1 2 3 4\nf 5 6 7 8\nf 1 5 6 2\nf 2 6 7 3\nf 3 7 8 4\nf 4 8 5 1"));
  expect(solid.faces.filter((face) => face.length === 3).length).toBeGreaterThanOrEqual(2);
});

it("knows which folds go away from the reader and which come towards him", () => {
  const star = solidFor({ kind: "shape", id: "star" });
  expect(star.edges.some((edge) => edge.angle > 0.2)).toBe(true);
  expect(star.edges.some((edge) => edge.angle < -0.2)).toBe(true);
  for (const id of ["cube", "globe", "house"]) expect(solidFor({ kind: "shape", id }).edges.every((edge) => edge.angle > 0)).toBe(true);
});

it("has every shape closed and one high", () => {
  for (const { id } of shapes) {
    const { edges, points, faces, normals } = solidFor({ kind: "shape", id });
    expect(edges.every((edge) => edge.sides.length === 2)).toBe(true);
    const heights = points.map(([, y]) => y);
    expect(Math.min(...heights)).toBeCloseTo(-0.5, 9);
    expect(Math.max(...heights)).toBeCloseTo(0.5, 9);
    // Every face is flat enough to be cut from paper.
    faces.forEach((face, i) => {
      for (const at of face) expect(Math.abs(dot(normals[i], sub(points[at], points[face[0]])))).toBeLessThan(0.01);
    });
  }
});

it("says what is wrong with a model that cannot be folded", () => {
  const flat = `${corner.replace("v 0 0 1", "v 1 1 0")}f 1 2 3\nf 1 2 4\nf 2 3 4\nf 3 1 4`;
  expect(messageOf(() => solidOf(readOBJ(flat)))).toMatch(/is flat/);
  // The same sheet lying down instead of standing up.
  expect(messageOf(() => solidOf(readOBJ(flat.replace(/v (\S+) (\S+) (\S+)/g, "v $1 $3 $2"))))).toMatch(/is flat/);
  expect(messageOf(() => solidOf(readOBJ(`${corner}f 1 2 3\nf 1 2 4`)))).toMatch(/too few faces/);
  // Three sheets that meet at one edge, as in an open book.
  expect(messageOf(() => solidOf(readOBJ(`${corner}v 1 1 1\nf 1 2 3\nf 1 2 4\nf 1 2 5\nf 3 4 5`)))).toMatch(/More than two faces/);
  const nowhere: Vec[] = [[0, 0, 0], [1, 0, 0], [0, Number.NaN, 0], [0, 0, 1]];
  expect(messageOf(() => solidOf({ points: nowhere, faces: [[0, 1, 2], [0, 1, 3], [1, 2, 3], [2, 0, 3]] }))).toMatch(/no valid position/);
});
