import { expect, it } from "vitest";
import { contrast, inkOn, isHex, partner, tone } from "./colour";
import { build, firstDesign, withShape } from "./design";
import { patternKinds, patternOn, usualSize } from "./patterns";
import { solidFor } from "./solids";
import { areaOf, boxOf, type Point } from "./vec";

/** The corners of a path, circles as their left and right ends. */
const cornersOf = (d: string): Point[] => [...d.matchAll(/([ML])(-?[\d.]+) (-?[\d.]+)|a([\d.]+) [\d.]+ 0 1 0 (-?[\d.]+) 0/g)].flatMap(([, command, x, y]): Point[] => (command ? [[Number(x), Number(y)]] : []));

it("draws every pattern on every face and never over its rim", () => {
  for (const id of ["globe", "house", "whale", "crystal"]) {
    for (const kind of patternKinds) {
      if (kind === "plain" || (kind === "world" && id !== "globe")) continue;
      const model = build({ ...withShape(firstDesign, { kind: "shape", id }), pattern: { kind, size: usualSize[kind], colour: null } });
      let drawn = 0;
      model.net.faces.forEach((face) => {
        const d = patternOn(face, model.standing[face.id], model.design.pattern, model.design.height);
        expect(d).not.toMatch(/NaN|Infinity/);
        if (d) drawn += 1;
        const box = boxOf(face.poly);
        for (const [x, y] of cornersOf(d)) {
          expect(x).toBeGreaterThan(box.x - 0.02);
          expect(x).toBeLessThan(box.x + box.w + 0.02);
          expect(y).toBeGreaterThan(box.y - 0.02);
          expect(y).toBeLessThan(box.y + box.h + 0.02);
        }
      });
      // Only the map may leave a face empty: some are all sea.
      expect(drawn / model.net.faces.length).toBeGreaterThan(kind === "world" ? 0.6 : 0.99);
    }
  }
});

it("covers half of the paper with stripes and checks", () => {
  const model = build({ ...withShape(firstDesign, { kind: "shape", id: "cube" }), height: 120, pattern: { kind: "stripes", size: 6, colour: null } });
  for (const kind of ["stripes", "checks"] as const) {
    const face = model.net.faces[1];
    const d = patternOn(face, model.standing[1], { kind, size: 6, colour: null }, 120);
    const painted = d.split("Z").filter(Boolean).reduce((sum, part) => sum + areaOf(cornersOf(part)), 0);
    expect(painted / areaOf(face.poly)).toBeGreaterThan(0.42);
    expect(painted / areaOf(face.poly)).toBeLessThan(0.58);
  }
});

it("puts the land where it is", () => {
  // Seen from the middle of the globe, more of the northern half is land.
  const model = build(firstDesign);
  const { points, faces } = solidFor(firstDesign.shape);
  let [north, south] = [0, 0];
  model.net.faces.forEach((face) => {
    const dots = patternOn(face, model.standing[face.id], firstDesign.pattern, 90).split("M").length - 1;
    const height = faces[face.id].reduce((sum, id) => sum + points[id][1], 0);
    if (height > 0) north += dots;
    else south += dots;
  });
  expect(north).toBeGreaterThan(south * 1.6);
});

it("keeps words and numbers readable on any paper", () => {
  for (const paper of ["#ffffff", "#000000", "#e4462a", "#ffc629", "#2e9e6b", "#6b3fa0", "#bee1f4", "#808080"]) {
    expect(contrast(paper, inkOn(paper))).toBeGreaterThan(3);
    expect(isHex(partner(paper))).toBe(true);
    // Shade makes paper darker, light makes it brighter, and both stay colours.
    const [dark, bright] = [tone(paper, 1), tone(paper, -0.3)];
    expect(isHex(dark) && isHex(bright)).toBe(true);
    if (paper !== "#000000") expect(contrast(dark, "#ffffff")).toBeGreaterThan(contrast(bright, "#ffffff"));
  }
});
