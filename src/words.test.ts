import { afterEach, expect, it } from "vitest";
import { build, type Design, firstDesign, withShape } from "./engine/design";
import { partnersAt } from "./engine/hit";
import { setDictionary } from "./i18n";
import type { ShapeRef } from "./engine/solids";
import { edgeText, guideWords, needsTape, stepText, written } from "./words";

const modelOf = (shape: ShapeRef, part: Partial<Design> = {}) => build({ ...withShape(firstDesign, shape), ...part });
const cube: ShapeRef = { kind: "shape", id: "cube" };
afterEach(() => setDictionary("en", {}));

it("counts only the lines that are folded in a step", () => {
  let flat = 0;
  // Two sides of this rock lie in one plane, so the paper between them is not creased.
  for (const [shape, height] of [[{ kind: "shape", id: "globe" }, 200], [{ kind: "shape", id: "tree" }, 90], [{ kind: "rock", seed: 42, detail: 18 }, 90]] as const) {
    const model = modelOf(shape, { height });
    const { net } = model;
    net.steps.forEach(({ folds }, index) => {
      const degrees = folds.map((fold) => Math.abs((net.folds[fold].angle * 180) / Math.PI));
      flat += degrees.filter((angle) => angle < 0.5).length;
      const bent = degrees.filter((angle) => angle >= 0.5).length;
      const [said] = stepText(model, index).match(/^Fold (\d+)|^Nothing to fold|^Join two parts/) ?? [""];
      expect(said, `${JSON.stringify(shape)}, step ${index + 1}`).toBe(bent ? `Fold ${bent}` : net.steps[index].joins === "parts" ? "Join two parts" : "Nothing to fold");
    });
  }
  expect(flat).toBeGreaterThan(0);
});

it("asks for tape where an edge has no tab, and for glue where it has one", () => {
  const glued = modelOf(cube, { height: 60 });
  const taped = modelOf(cube, { height: 60, tab: 0 });
  expect(glued.net.tabs).toHaveLength(glued.net.seams.length);
  glued.net.steps.forEach((_, index) => {
    expect([needsTape(glued, index), /glue/.test(stepText(glued, index)), /tape/.test(stepText(glued, index))]).toEqual([false, true, false]);
  });
  expect(taped.net.tabs).toHaveLength(0);
  taped.net.steps.forEach((_, index) => {
    expect([needsTape(taped, index), /glue/.test(stepText(taped, index)), /tape/.test(stepText(taped, index))]).toEqual([true, false, true]);
    // The printed guide says the same.
    expect(guideWords(taped).step(index)).toBe(stepText(taped, index));
  });
  const said = (model: typeof glued) => {
    const partners = partnersAt(model, model.net.seams[0].edge);
    return partners ? edgeText(model, partners) : [];
  };
  expect(said(glued)).toContain("Fold it 90° away from you.");
  expect(said(taped)).toContain("It has no tab: close it with tape.");
  expect(said(taped)[0]).toBe("Edge 1 is 60 mm long.");
});

it("writes lengths as the language does, with the digits that the sheets have too", () => {
  expect([written(90), written(173.5), written(41.96)]).toEqual(["90", "173.5", "42"]);
  setDictionary("de", {});
  expect(written(173.5)).toBe("173,5");
  setDictionary("hi", {});
  expect(written(173.5)).toBe("173.5");
  setDictionary("ar", {});
  expect(written(90)).toBe("90");
  expect(written(173.5)).toMatch(/^173[.,٫]5$/);
});
