import { it, expect } from "vitest";
import { collection, create, unfold, readOBJ, overlap } from "./model";
import { net } from "./paper";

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
