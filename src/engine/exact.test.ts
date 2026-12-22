import { expect, it } from "vitest";
import { acos, asin, atan2, cos, far, sin, tan } from "./exact";

const off = (a: number, b: number) => Math.abs(a - b);

it("agrees with the browser's own angles", () => {
  let worst = 0;
  for (let x = -20; x <= 20; x += 0.0137) {
    worst = Math.max(worst, off(sin(x), Math.sin(x)), off(cos(x), Math.cos(x)));
    if (Math.abs(Math.cos(x)) > 0.1) worst = Math.max(worst, off(tan(x), Math.tan(x)) / 10);
  }
  for (let x = -1; x <= 1; x += 0.00317) worst = Math.max(worst, off(asin(x), Math.asin(x)), off(acos(x), Math.acos(x)));
  for (let turn = 0; turn < 7; turn += 0.0091) worst = Math.max(worst, off(atan2(Math.sin(turn) * 3, Math.cos(turn) * 3), Math.atan2(Math.sin(turn) * 3, Math.cos(turn) * 3)));
  expect(worst).toBeLessThan(2e-14);
});

it("hits the angles that decide between two equal nets", () => {
  expect(sin(0)).toBe(0);
  expect(cos(0)).toBe(1);
  expect(sin(Math.PI / 2)).toBe(1);
  expect(cos(Math.PI)).toBe(-1);
  expect(atan2(0, 1)).toBe(0);
  expect(atan2(1, 0)).toBe(Math.PI / 2);
  expect(atan2(0, 0)).toBe(0);
  expect(far(3, 4)).toBe(5);
  expect(far(2, 3, 6)).toBe(7);
});
