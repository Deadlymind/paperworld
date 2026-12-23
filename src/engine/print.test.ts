import { expect, it } from "vitest";
import { build, firstDesign, type Model, widthOf, withShape } from "./design";
import { ink, type Mark } from "./draw";
import { edgeMarks } from "./guide";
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
  const pages = sheetPages(model, { title: "Globe", cut: "Cut", away: "Away", towards: "Towards", glue: "Glue", ruler: "50 mm", sheet: (number, count) => `${number}/${count}`, joint: () => "" });
  expect(pages.length).toBeGreaterThan(1);
  pages.forEach(({ w, h, marks }, index) => {
    expect([Math.min(w, h), Math.max(w, h)]).toEqual([210, 297]);
    expect(flat(marks).some((mark) => mark.kind === "text" && mark.text === `${index + 1}/${pages.length}`)).toBe(true);
  });
});

it("keeps a pattern clear of the words on it, on the model and on paper", () => {
  const { seen } = standScene(modelOf("cube"), { yaw: 20, pitch: 30 });
  const face = Number(seen[0].key.slice(1));
  const model = modelOf("cube", { height: 60, pattern: { kind: "stars", size: 9, colour: null }, faces: { [face]: { text: "Hello" } } });
  const below = (marks: Mark[]) => {
    const all = flat(marks);
    return all[all.findIndex((mark) => mark.kind === "text" && mark.text === "Hello") - 1];
  };
  const onPaper = (one: Model) => below(sheetPages(one, { title: "", cut: "", away: "", towards: "", glue: "", ruler: "", sheet: () => "", joint: () => "" })[0].marks);
  const { fill, label } = model.art[face];
  const free = { kind: "path", d: label?.room, fill };
  expect(onPaper(model)).toMatchObject(free);
  expect(below(sceneMarks(model, seen, { depth: 0 }))).toMatchObject(free);
  // Plain paper needs none, and ink saver prints no colours at all.
  for (const part of [{ pattern: { kind: "plain", size: 8, colour: null } }, { lowInk: true }] as const) expect(onPaper(build({ ...model.design, ...part }))).not.toMatchObject(free);
});

it("marks two edges that meet with their number, and once when they are close", () => {
  const texts = (marks: Mark[]) => marks.flatMap((mark) => (mark.kind === "text" ? [[mark.text, mark.at[4]]] : []));
  const far = edgeMarks([[[0, 0], [0, 40]], [[60, 0], [60, 40]]], "7", 1);
  expect(texts(far)).toEqual([["7", 0], ["7", 60]]);
  // The dashes between them lie on a white line, so that they show on dark tables too.
  const across = far.flatMap((mark) => (mark.kind === "path" && mark.d === "M0.00 20.00L60.00 20.00" ? [[mark.line, Boolean(mark.dash)]] : []));
  expect(across).toEqual([["#ffffff", false], [ink, true]]);
  expect(texts(edgeMarks([[[0, 0], [0, 40]], [[4, 0], [4, 40]]], "7", 1))).toEqual([["7", 2]]);
  // A fold has no number.
  expect(edgeMarks([[[0, 0], [0, 40]]], "", 1)).toHaveLength(2);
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
