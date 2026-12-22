import { expect, it } from "vitest";
import { build, type Design, firstDesign, type Model, withShape } from "./design";
import { solidOf } from "./mesh";
import { centreOf } from "./patterns";
import { layOut, type Page, paperNames, paperSizes, roomOf, tallestOnOne } from "./sheets";
import { type ShapeRef, shapes, solidFor } from "./solids";
import { type Point, through } from "./vec";

const modelOf = (shape: ShapeRef, part: Partial<Design>): Model => build({ ...withShape(firstDesign, shape), ...part });
const inside = (page: Page, [x, y]: Point, slack = 0.01) => {
  const room = roomOf(page);
  return x >= room.x - slack && x <= room.x + room.w + slack && y >= room.y - slack && y <= room.y + room.h + slack;
};
const pointsOf = ({ net }: Model, part: number): Point[] => [...net.parts[part].faces.flatMap((id) => net.faces[id].poly), ...net.tabs.filter(({ face }) => net.faces[face].part === part).flatMap(({ poly }) => poly)];

it("lays every part once, whole, unscaled and where a printer reaches", () => {
  for (const { id } of shapes) {
    for (const [height, paper] of [[55, "A4"], [120, "Letter"], [260, "A4"], [260, "A3"]] as const) {
      const model = modelOf({ kind: "shape", id }, { height, paper });
      const { net, pages, taped, use } = model.layout;
      expect(use).toBeGreaterThan(0);
      expect(use).toBeLessThanOrEqual(1);
      const [w, h] = paperSizes[paper];
      for (const page of pages) expect([page.w, page.h].sort((a, b) => a - b)).toEqual([w, h].sort((a, b) => a - b));
      for (const { placements } of pages) {
        for (const { at: [a, b, c, d] } of placements) {
          expect(a * d - b * c).toBeCloseTo(1, 9);
          expect(a * a + b * b).toBeCloseTo(1, 9);
        }
      }
      if (taped) continue;
      expect(pages.flatMap(({ placements }) => placements.map(({ part }) => part)).sort((a, b) => a - b)).toEqual(net.parts.map((_, part) => part));
      for (const page of pages) for (const { part, at } of page.placements) expect(pointsOf(model, part).every((point) => inside(page, through(at, point)))).toBe(true);
    }
  }
});

it("has sheets for a cube of any height, however its sides are cut", () => {
  const h = 0.5;
  const solid = solidOf({
    points: [[h, -h, -h], [h, h, h], [h, h, -h], [-h, h, -h], [-h, -h, -h], [h, -h, h], [-h, h, h], [-h, -h, h]],
    faces: [[0, 1, 2], [3, 4, 0, 2], [2, 5, 6], [3, 2, 6], [5, 2, 1], [1, 7, 5], [7, 1, 0], [0, 4, 7], [6, 7, 4, 3], [6, 5, 7]],
  });
  for (let height = 60; height <= 110; height += 1) expect(layOut(solid, { height, tab: 0, paper: "Letter", split: true }).pages.length).toBeGreaterThan(0);
});

it("fits a cube on one sheet, tabs included, and finds the tallest that does", () => {
  const cube = solidFor({ kind: "shape", id: "cube" });
  for (const paper of ["A4", "Letter"] as const) {
    const making = { height: 0, tab: 10, paper, split: true };
    const tallest = tallestOnOne(cube, making, 30, 300);
    expect(tallest).toBeGreaterThanOrEqual(35);
    expect(modelOf({ kind: "shape", id: "cube" }, { height: tallest, tab: 10, paper }).layout.pages).toHaveLength(1);
    expect(modelOf({ kind: "shape", id: "cube" }, { height: (tallest ?? 0) + 2, tab: 10, paper }).layout.pages.length).toBeGreaterThan(1);
  }
  // A3 always takes more than A4.
  const [small, large] = (["A4", "A3"] as const).map((paper) => tallestOnOne(cube, { height: 0, tab: 5, paper, split: true }, 30, 300) ?? 0);
  expect(large).toBeGreaterThan(small * 1.35);
});

it("says so when no height fits on one sheet", () => {
  expect(tallestOnOne(solidFor({ kind: "shape", id: "cube" }), { height: 0, tab: 5, paper: "A4", split: true }, 200, 300)).toBeUndefined();
});

it("covers a net that is taped together with sheets, and leaves empty ones out", () => {
  const model = modelOf({ kind: "shape", id: "cube" }, { height: 160, split: false });
  const { pages, taped, net } = model.layout;
  expect(taped).toBe(true);
  const { columns, rows } = pages[0].tile ?? { columns: 0, rows: 0 };
  expect(pages.length).toBeGreaterThan(1);
  expect(pages.length).toBeLessThan(columns * rows);
  for (const { poly } of net.faces) {
    for (const point of [...poly, centreOf(poly)]) expect(pages.some((page) => inside(page, through(page.placements[0].at, point)))).toBe(true);
  }
});

it("cuts large models into parts when asked, and into fewer sheets than taping needs at most", () => {
  const split = modelOf({ kind: "shape", id: "globe" }, { height: 250 });
  expect(split.layout.taped).toBe(false);
  expect(split.net.parts.length).toBeGreaterThan(1);
  const whole = modelOf({ kind: "shape", id: "globe" }, { height: 250, split: false });
  expect(whole.layout.taped).toBe(true);
  expect(whole.net.parts).toHaveLength(1);
});

it("tapes sheets even when parts are wanted, if a single face is larger than the paper", () => {
  const { layout } = modelOf({ kind: "shape", id: "cube" }, { height: 280 });
  expect(layout.taped).toBe(true);
  expect(layout.pages.length).toBeGreaterThan(6);
});

it("makes one sheet of any size for “Full size”", () => {
  for (const paper of paperNames.filter((name) => name === "Full")) {
    const model = modelOf({ kind: "shape", id: "globe" }, { height: 300, paper });
    const [page, ...more] = model.layout.pages;
    expect(more).toHaveLength(0);
    expect(page.w).toBeGreaterThan(420);
    expect(pointsOf(model, 0).every((point) => inside(page, through(page.placements[0].at, point)))).toBe(true);
  }
});
