import { expect, it } from "vitest";
import { solidOf } from "./mesh";
import { simplify } from "./simplify";
import { shapes, solidFor, turned } from "./solids";
import { plansFor, unfold } from "./unfold";

/** A ball of many small triangles, as a 3D program would export it. */
const ball = (rings: number) =>
  turned(
    Array.from({ length: rings + 1 }, (_, i): [number, number] => {
      const angle = (Math.PI * i) / rings;
      return [Math.max(0, Math.sin(angle)), -Math.cos(angle)];
    }).map(([radius, height], i): [number, number] => [i === 0 || i === rings ? 0 : radius, height]),
    rings * 2,
  );

function run(mesh: Parameters<typeof simplify>[0], most: number) {
  const work = simplify(mesh, most);
  const progress: number[] = [];
  for (;;) {
    const step = work.next();
    if (step.done) return { mesh: step.value, progress };
    progress.push(step.value);
  }
}

it("turns thousands of triangles into a few faces that still make a closed ball", () => {
  const { mesh, progress } = run(ball(40), 90);
  const solid = solidOf(mesh);
  expect(solid.faces.length).toBeLessThanOrEqual(90);
  expect(solid.faces.length).toBeGreaterThan(40);
  expect(solid.edges.every((edge) => edge.sides.length === 2)).toBe(true);
  // Still round.
  expect(solid.spread[0]).toBeGreaterThan(0.9);
  expect(solid.spread[0]).toBeLessThan(1.1);
  const net = unfold(solid, { height: 100, tab: 5, plan: plansFor(solid)[0] });
  expect(net.faces).toHaveLength(solid.faces.length);
  // Progress only moves forward and ends below 1.
  expect(progress.every((value, i) => value >= (progress[i - 1] ?? 0) && value <= 1)).toBe(true);
});

it("leaves a model alone that already has few faces", () => {
  for (const { id } of shapes) {
    const solid = solidFor({ kind: "shape", id });
    const { mesh } = run({ points: solid.points, faces: solid.faces }, 400);
    expect(solidOf(mesh).faces).toHaveLength(solid.faces.length);
  }
});
