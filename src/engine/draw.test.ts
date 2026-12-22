import { expect, it } from "vitest";
import { build, type Design, firstDesign, widthOf, withShape } from "./design";
import { cutLine, dashes, type Mark, needsLine, pageMarks, type Words } from "./draw";
import { far } from "./exact";
import { type ShapeRef, shapes } from "./solids";
import { marksToSvg, svgFile } from "./svg";
import type { Point } from "./vec";

const words: Words = { title: "R&D <gift>", cut: "Cut", away: "Fold away from you", towards: "Fold towards you", glue: "Glue", ruler: "50 mm", sheet: (number, count) => `Sheet ${number} of ${count}` };
/** Small enough for one sheet. */
const modelOf = (shape: ShapeRef, part: Partial<Design> = {}) => build({ ...withShape(firstDesign, shape), height: 55, ...part });
const all = (marks: readonly Mark[]): Exclude<Mark, { kind: "group" }>[] => marks.flatMap((mark) => (mark.kind === "group" ? all(mark.marks) : [mark]));
const longOf = (line: readonly Point[]) => line.reduce((sum, a, i) => sum + far(a[0] - line[(i + 1) % line.length][0], a[1] - line[(i + 1) % line.length][1]), 0);
const lengthOf = ([a, b]: readonly Point[]) => far(a[0] - b[0], a[1] - b[1]);

it("draws one line around faces and tabs, as long as everything that is cut", () => {
  for (const { id } of shapes) {
    const { net } = modelOf({ kind: "shape", id });
    // Every seam is cut twice: once around its tab, once along the bare edge.
    const wanted = net.seams.reduce((sum, { length, tab }) => sum + length + (tab ? longOf(tab.poly) - lengthOf([tab.poly[0], tab.poly[3]]) : length), 0);
    expect(longOf(cutLine(net, 0))).toBeCloseTo(wanted, 4);
  }
});

it("scores every joined edge once and every tab once", () => {
  for (const { id } of shapes) {
    const model = modelOf({ kind: "shape", id });
    const broken = all(pageMarks(model, 0, words)).filter((mark) => mark.kind === "path" && mark.layer === "fold");
    expect(broken).toHaveLength(model.net.folds.length + model.net.tabs.length);
    const away = broken.filter((mark) => mark.kind === "path" && mark.dash === dashes.away).length;
    const angles = [...model.net.folds, ...model.net.tabs.map(({ seam }) => model.net.seams[seam])].map(({ angle }) => angle);
    expect(away).toBe(angles.filter((angle) => angle > 0).length);
  }
});

it("prints the number of a seam at both of its edges", () => {
  const model = modelOf({ kind: "shape", id: "crystal" }, { height: 120 });
  const numbers = all(pageMarks(model, 0, words)).flatMap((mark) => (mark.kind === "text" && /^\d+$/.test(mark.text) ? [Number(mark.text)] : []));
  expect(numbers.sort((a, b) => a - b)).toEqual(model.net.seams.flatMap(({ number }) => [number, number]));
  expect(all(pageMarks(modelOf({ kind: "shape", id: "crystal" }, { height: 120, numbers: false }), 0, words)).some((mark) => mark.kind === "text" && /^\d+$/.test(mark.text))).toBe(false);
});

it("cuts a long title before it reaches the number of the sheet", () => {
  const model = modelOf({ kind: "shape", id: "octahedron" });
  const upright = "A name of a usual length stays whole";
  for (const title of [upright, "THIN PLATE ".repeat(8), "紙".repeat(80)]) {
    const texts = pageMarks(model, 0, { ...words, title }).flatMap((mark) => (mark.kind === "text" ? [mark] : []));
    const [shown, number] = [texts.find(({ own }) => own), texts.find(({ align }) => align === "end")];
    if (!shown || !number) throw new Error("a text is missing");
    expect(shown.text).toMatch(title === upright ? /whole$/ : /…$/);
    expect(shown.at[4] + widthOf(shown.text) * shown.size).toBeLessThan(number.at[4] - widthOf(number.text) * number.size);
  }
});

it("underlines numbers that turn into another one upside down", () => {
  expect([6, 9, 16, 66, 68, 86, 91, 98, 99, 168].every(needsLine)).toBe(true);
  // 8, 11, 69, 88 and 96 stay what they are, and no number starts with 0.
  expect([0, 1, 2, 5, 8, 10, 11, 25, 60, 69, 88, 96].some(needsLine)).toBe(false);
});

it("saves ink: no fills, no colours of the visitor, but all lines, numbers and words", () => {
  const papers = ["#112233", "#445566", "#778899", "#aabbcc"] as const;
  const model = modelOf({ kind: "shape", id: "cube" }, { lowInk: true, papers, height: 60, faces: { 1: { fill: "#dd1100", text: "R&D <gift>" } } });
  const svg = marksToSvg(pageMarks(model, 0, words));
  expect(svg).not.toMatch(/#112233|#445566|#778899|#aabbcc|#dd1100/i);
  expect(svg).toContain("stroke-dasharray");
  expect(svg).toContain(">R&amp;D &lt;gift&gt;</text>");
  const colourful = marksToSvg(pageMarks(build({ ...model.design, lowInk: false }), 0, words));
  expect(colourful).toMatch(/#dd1100/i);
});

it("writes an SVG file in millimetres with a layer for every tool of a cutting machine", () => {
  const model = modelOf({ kind: "shape", id: "globe" }, { height: 160, faces: { 0: { text: "\uD800 a&b" } } });
  const { pages } = model.layout;
  expect(pages.length).toBeGreaterThan(1);
  const file = svgFile(pages.map((page, index) => ({ w: page.w, h: page.h, marks: pageMarks(model, index, words) })), "R&D <gift>", "Made of paper", { colour: "Colour", fold: "Fold", cut: "Cut", note: "Notes" });
  const wide = pages.reduce((sum, { w }) => sum + w + 10, -10);
  expect(file).toContain(`width="${wide}mm" height="${Math.max(...pages.map(({ h }) => h))}mm"`);
  expect(file).toContain("<title>R&amp;D &lt;gift&gt;</title>");
  for (const layer of ["colour", "fold", "cut", "note"]) expect(file).toContain(`<g id="${layer}" inkscape:groupmode="layer"`);
  expect(file.slice(file.indexOf('<g id="cut"'), file.indexOf('<g id="note"')).match(/<path/g)).toHaveLength(model.net.parts.length);
  expect(file).not.toMatch(/NaN|Infinity|undefined|\uD800/);
  // As many tags open as close.
  expect(file.match(/<g[ >]/g)?.length).toBe(file.match(/<\/g>/g)?.length);
});
