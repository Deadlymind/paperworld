import { expect, it } from "vitest";
import { build, type Design, firstDesign, widthOf, withShape } from "./design";
import { cutLine, dashes, type Mark, needsLine, pageMarks, partMarks, type Words } from "./draw";
import { far } from "./exact";
import { type ShapeRef, shapes } from "./solids";
import { marksToSvg, svgFile } from "./svg";
import { contains, type Point, through } from "./vec";

const words: Words = { title: "R&D <gift>", cut: "Cut", away: "Fold away from you", towards: "Fold towards you", glue: "Glue", ruler: "50 mm", sheet: (number, count) => `Sheet ${number} of ${count}`, joint: (letter, sheet) => `Lay it on ${letter} of ${sheet}` };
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

it("finds room for both numbers of every edge, however small the model is", () => {
  for (const id of ["tree", "pencil", "whale", "heart"]) {
    for (const height of [30, 60]) {
      const { net, art, design } = modelOf({ kind: "shape", id }, { height });
      const numbers = net.parts.flatMap((_, part) =>
        partMarks(net, part, art, design).flatMap((mark) => {
          if (mark.kind !== "text" || !/^\d+$/.test(mark.text)) return [];
          // Digits are about 0.72 of their size high and stand on the line.
          const [half, high] = [(widthOf(mark.text) * mark.size) / 2, mark.size * 0.72];
          return [{ number: Number(mark.text), size: mark.size, corners: ([[-half, 0], [half, 0], [half, -high], [-half, -high]] as Point[]).map((corner) => through(mark.at, corner)) }];
        }),
      );
      expect(numbers.map(({ number }) => number).sort((a, b) => a - b), `${id}, ${height} mm`).toEqual(net.seams.flatMap(({ number }) => [number, number]).sort((a, b) => a - b));
      const papers = [...net.faces, ...net.tabs].map(({ poly }) => poly);
      for (const { size, corners } of numbers) if (size > 0.7) expect(papers.some((poly) => corners.every((corner) => contains(poly, corner)))).toBe(true);
    }
  }
});

/** Every line where two sheets are taped: its letter, and where its middle lies on the paper of the sheet. */
function jointsOn(marks: readonly Mark[]) {
  return marks.flatMap((mark, i) => {
    if (mark.kind !== "path" || mark.dash?.[0] !== 0.6) return [];
    const letter = marks.slice(i).find((one) => one.kind === "text");
    const [x, y, way, length] = mark.d.match(/^M([\d.]+) ([\d.]+)([hv])([\d.]+)$/)?.slice(1) ?? [];
    const half = Number(length) / 2;
    return [{ letter: letter?.kind === "text" ? letter.text : "", middle: [Number(x) + (way === "h" ? half : 0), Number(y) + (way === "v" ? half : 0)] }];
  });
}

it("marks every joint of taped sheets on two of them, at the same place of the net", () => {
  for (const [id, height, paper] of [["cube", 200, "A4"], ["house", 200, "Letter"], ["globe", 200, "A4"], ["pyramid", 300, "A3"]] as const) {
    const model = modelOf({ kind: "shape", id }, { height, paper, split: false });
    const { pages, taped } = model.layout;
    expect(taped).toBe(true);
    const found = new Map<string, { sheet: number; at: number[] }[]>();
    const said: [string, number, number][] = [];
    pages.forEach((page, index) => {
      const marks = pageMarks(model, index, words);
      const [{ at }] = page.placements;
      // All sheets show the net unturned to each other, so its zero point is all that differs.
      for (const { letter, middle } of jointsOn(marks)) found.set(letter, [...(found.get(letter) ?? []), { sheet: index + 1, at: [middle[0] - at[4], middle[1] - at[5]] }]);
      for (const mark of marks) {
        const told = mark.kind === "text" ? mark.text.match(/^Lay it on (\w+) of (\d+)$/) : null;
        if (told) said.push([told[1], Number(told[2]), index + 1]);
      }
    });
    expect(found.size).toBeGreaterThan(0);
    for (const [letter, both] of found) {
      expect(both, `${id}, line ${letter}`).toHaveLength(2);
      const [first, second] = both;
      expect(far(first.at[0] - second.at[0], first.at[1] - second.at[1])).toBeLessThan(0.02);
      // The later sheet is cut there, and says on which line of which sheet it goes.
      expect(said.filter(([line]) => line === letter)).toEqual([[letter, first.sheet, second.sheet]]);
    }
  }
});

it("keeps the words at the foot of a sheet apart and where a printer reaches, however long they are", () => {
  const languages = [
    ["Schneiden", "Von dir weg falten", "Zu dir hin falten", "Kleben", "Mit 100 % drucken: Diese Linie ist 50 mm lang", "Blatt 1 von 12"],
    ["Резать", "Согнуть от себя", "Согнуть к себе", "Клеить", "Печатать в масштабе 100 %: эта линия — 50 мм", "Лист 1 из 12"],
    ["Cut along it now", "Fold away from yourself, please", "Fold it back towards yourself", "Glue on here", "Please print at 100 %: this line here is 50 mm long", "This is sheet 1 of 12"],
  ];
  for (const [cut, away, towards, glue, ruler, sheet] of languages) {
    for (const paper of ["A4", "Letter"] as const) {
      // The star has folds of both kinds, and tabs.
      const model = modelOf({ kind: "shape", id: "star" }, { height: 90, paper });
      const { w, h } = model.layout.pages[0];
      const texts = pageMarks(model, 0, { title: "Star for the window of the kitchen", cut, away, towards, glue, ruler, sheet: () => sheet, joint: () => "" }).flatMap((mark) => {
        if (mark.kind !== "text") return [];
        const long = widthOf(mark.text) * mark.size;
        const [x, y] = [mark.at[4], mark.at[5]];
        return [{ text: mark.text, y, from: mark.align === "end" ? x - long : x, to: mark.align === "end" ? x : x + long }];
      });
      expect(texts.map(({ text }) => text)).toEqual(expect.arrayContaining([cut, away, towards, glue, ruler, sheet]));
      for (const one of texts) {
        // Some printers leave 6 mm white. Below the line, letters such as g need a fifth of their size.
        expect(one.from).toBeGreaterThan(6);
        expect(one.to).toBeLessThan(w - 6);
        expect(one.y).toBeLessThan(h - 7);
        for (const other of texts) if (other !== one && Math.abs(other.y - one.y) < 2) expect(other.from >= one.to || other.to <= one.from, `${one.text} / ${other.text}`).toBe(true);
      }
    }
  }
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
