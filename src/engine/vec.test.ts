import { expect, it } from "vitest";
import { dice } from "./solids";
import { boxOf, outline, type Point } from "./vec";

it("wraps every corner, also where rounding decides which of them comes first", () => {
  const next = dice(7);
  for (let round = 0; round < 400; round += 1) {
    // Upright sides like those of a cube's net: the corners on them are a hair apart.
    const points = Array.from({ length: 12 }, (): Point => [Math.floor(next() * 3) * 40 + next() * 1e-13, Math.floor(next() * 5) * 30 + next() * 1e-13]);
    const [all, wrapped] = [boxOf(points), boxOf(outline(points))];
    for (const side of ["x", "y", "w", "h"] as const) expect(wrapped[side]).toBeCloseTo(all[side], 9);
  }
});
