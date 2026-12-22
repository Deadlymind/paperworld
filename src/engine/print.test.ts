import { expect, it } from "vitest";
import { build, firstDesign, type Model, widthOf, withShape } from "./design";
import type { Mark } from "./draw";
import { sceneMarks } from "./picture";
import { type GuideWords, guideCount, guidePages, sheetPages, wrap } from "./print";
import { standScene, usualView } from "./table";

const words: GuideWords = { heading: "How it goes", before: "Cut, score, fold, glue.", step: (index) => `Do step ${index + 1}`, page: (number, count) => `${number}/${count}`, rtl: false };
const flat = (marks: readonly Mark[]): Exclude<Mark, { kind: "group" }>[] => marks.flatMap((mark) => (mark.kind === "group" ? flat(mark.marks) : [mark]));
const modelOf = (id: string, part: Partial<Model["design"]> = {}) => build({ ...withShape(firstDesign, { kind: "shape", id }), ...part });

it("prints every step of the gluing order once", () => {
  for (const [id, paper, w, h] of [["globe", "A4", 210, 297], ["whale", "Letter", 215.9, 279.4], ["tree", "A3", 297, 420], ["cube", "Full", 210, 297]] as const) {
    const model = modelOf(id, { paper });
    const pages = guidePages(model, words);
    expect(pages).toHaveLength(guideCount(model));
    const said = pages.flatMap(({ marks }) => flat(marks).flatMap((mark) => (mark.kind === "text" ? [mark.text] : [])));
    model.net.steps.forEach((_, index) => expect(said.filter((text) => text === `Do step ${index + 1}`)).toHaveLength(1));
    for (const page of pages) {
      expect([page.w, page.h]).toEqual([w, h]);
      for (const mark of flat(page.marks)) expect(mark.kind === "path" ? mark.d : mark.at.join()).not.toMatch(/NaN|Infinity|undefined/);
    }
  }
});

it("starts at the right for languages that do", () => {
  const model = modelOf("cube");
  const places = (rtl: boolean) =>
    guidePages(model, { ...words, rtl }).flatMap(({ marks }) => marks.flatMap((mark) => (mark.kind === "text" && mark.text.includes("Do step 1") ? [[mark.at[4], mark.align]] : [])));
  const [[left, start]] = places(false);
  const [[right, end]] = places(true);
  expect([start, end]).toEqual(["start", "end"]);
  expect(Number(left)).toBeLessThan(105);
  expect(Number(right)).toBeCloseTo(210 - Number(left), 1);
});

it("breaks lines between words, and inside words only when it must", () => {
  const text = "Fold 3 lines, then glue the two edges with the number 12.";
  for (const room of [8, 12, 20]) {
    const lines = wrap(text, room);
    expect(lines.join(" ")).toBe(text);
    for (const line of lines) expect(widthOf(line)).toBeLessThanOrEqual(room);
  }
  expect(wrap("同じ番号の二つの辺をのりで貼り合わせます", 6).join("")).toBe("同じ番号の二つの辺をのりで貼り合わせます");
  expect(wrap("Donaudampfschifffahrt", 5).length).toBeGreaterThan(1);
  expect(wrap("", 5)).toEqual([]);
});

it("puts one sheet on one page, in the size of the paper", () => {
  const model = modelOf("globe", { height: 220 });
  const pages = sheetPages(model, { title: "Globe", cut: "Cut", away: "Away", towards: "Towards", glue: "Glue", ruler: "50 mm", sheet: (number, count) => `${number}/${count}` });
  expect(pages.length).toBeGreaterThan(1);
  pages.forEach(({ w, h, marks }, index) => {
    expect([Math.min(w, h), Math.max(w, h)]).toEqual([210, 297]);
    expect(flat(marks).some((mark) => mark.kind === "text" && mark.text === `${index + 1}/${pages.length}`)).toBe(true);
  });
});

it("draws the folded model with its patterns and words, or as white paper", () => {
  const model = modelOf("cube", { faces: { 1: { text: "Hello" }, 2: { text: "there" }, 3: { text: "you" } } });
  const { seen } = standScene(model, usualView(model.design.shape));
  const coloured = flat(sceneMarks(model, seen));
  const said = (marks: Mark[]) => flat(marks).flatMap((mark) => (mark.kind === "text" ? [mark.text] : []));
  const front = seen.map(({ key }) => Number(key.slice(1)));
  expect(said(coloured).length).toBe([1, 2, 3].filter((id) => front.includes(id)).length);
  const papers = new Set(coloured.flatMap((mark) => (mark.kind === "path" && mark.fill ? [mark.fill] : [])));
  expect(papers.size).toBeGreaterThan(3);
  const white = sceneMarks(model, seen, { depth: 0, white: true, outline: 0.2 });
  expect(said(white)).toEqual(said(coloured));
  for (const mark of flat(white)) if (mark.kind === "path") expect(mark.fill).toBe("#ffffff");
});
