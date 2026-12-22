import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { maxFaces } from "./mesh";
import { openFile } from "./open";

/** A ball with bumps as an OBJ file. */
function ball(rings: number): File {
  const around = rings * 2;
  const id = (ring: number, step: number) => (ring === 0 ? 1 : ring === rings ? 2 + (rings - 1) * around : 2 + (ring - 1) * around + (step % around));
  const lines: string[] = ["v 0 30 0"];
  for (let ring = 1; ring < rings; ring += 1) {
    for (let step = 0; step < around; step += 1) {
      const [a, b] = [(Math.PI * ring) / rings, (2 * Math.PI * step) / around];
      const reach = 30 + 3 * Math.sin(4 * a) * Math.cos(3 * b);
      lines.push(`v ${Math.sin(a) * Math.cos(b) * reach} ${Math.cos(a) * reach} ${Math.sin(a) * Math.sin(b) * reach}`);
    }
  }
  lines.push("v 0 -30 0");
  for (let ring = 0; ring < rings; ring += 1) {
    for (let step = 0; step < around; step += 1) {
      const [p, q, r, s] = [id(ring, step), id(ring + 1, step), id(ring + 1, step + 1), id(ring, step + 1)];
      if (ring < rings - 1) lines.push(`f ${p} ${r} ${q}`);
      if (ring > 0) lines.push(`f ${p} ${s} ${r}`);
    }
  }
  return new File([lines.join("\n")], "ball.obj");
}

// The work rests every 12 ms. With a clock that moves at every look, that is the same on slow and on fast computers.
beforeEach(() => {
  let now = 0;
  vi.spyOn(Date, "now").mockImplementation(() => {
    now += 1;
    return now;
  });
});
afterEach(() => vi.restoreAllMocks());

it("says how far it is and rests in between", async () => {
  const shares: number[] = [];
  let rests = 0;
  const { base, found } = await openFile(ball(24), (share) => shares.push(share), () => {
    rests += 1;
    return undefined;
  });
  expect(found).toBe(24 * 48 * 2 - 48 * 2);
  expect(base.faces.length).toBeLessThanOrEqual(maxFaces);
  expect(shares[0]).toBe(0);
  expect(shares.length).toBeGreaterThan(5);
  expect([...shares].sort((a, b) => a - b)).toEqual(shares);
  expect(rests).toBeGreaterThan(5);
});

it("stops when resting says so", async () => {
  let rests = 0;
  const work = openFile(ball(24), () => undefined, () => {
    rests += 1;
    if (rests === 3) throw new Error("enough");
    return undefined;
  });
  await expect(work).rejects.toThrow(/enough/);
  expect(rests).toBe(3);
});
