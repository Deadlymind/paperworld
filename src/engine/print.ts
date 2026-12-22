// Everything that goes to the printer: the sheets to cut out, and the order of gluing when it is wanted.
import { type Model, widthOf } from "./design";
import { ink, type Mark, pageMarks, type Words } from "./draw";
import { stepMarks } from "./guide";
import { sceneMarks } from "./picture";
import { paperSizes } from "./sheets";
import { standScene, usualView } from "./table";
import { boxOf } from "./vec";

export type Printed = { w: number; h: number; marks: Mark[] };
export type GuideWords = {
  heading: string;
  /** The line below the heading. */
  before: string;
  /** What to do in a step, counted from 0. */
  step: (index: number) => string;
  page: (number: number, count: number) => string;
  /** The language runs from right to left, and so do the steps. */
  rtl: boolean;
};

export const sheetPages = (model: Model, words: Words): Printed[] => model.layout.pages.map(({ w, h }, index) => ({ w, h, marks: pageMarks(model, index, words) }));

/** Breaks a text into lines. `room` is the length of a line in units of the letter size. */
export function wrap(text: string, room: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ").filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (widthOf(longer) <= room) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    // Languages without spaces, and words longer than a line, break anywhere.
    for (const letter of word) {
      if (line && widthOf(line + letter) > room) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const edge = 12;
const top = 36;
const across = 6;
const between = 7;
const head = 12.5;

/** How the steps are spread over the pages: twelve on a sheet of A4. */
function gridOf({ design, net }: Model) {
  const [w, h] = paperSizes[design.paper === "Full" ? "A4" : design.paper];
  const columns = Math.max(1, Math.floor((w - 2 * edge + across) / (54 + across)));
  const space = h - top - edge - 6;
  const rows = Math.max(1, Math.round((space + between) / 60));
  const [wide, high] = [(w - 2 * edge - across * (columns - 1)) / columns, (space - between * (rows - 1)) / rows];
  return { w, h, columns, wide, high, perPage: columns * rows, count: Math.ceil(net.steps.length / (columns * rows)) };
}
export const guideCount = (model: Model): number => gridOf(model).count;

/** The gluing guide: every step with its picture. */
export function guidePages(model: Model, { heading, before, step: sentence, page: pageWords, rtl }: GuideWords): Printed[] {
  const { design, net } = model;
  const { w, h, columns, wide, high, perPage, count } = gridOf(model);
  const text = (words: string, x: number, y: number, size: number, own = false, far = false): Mark => ({ kind: "text", layer: "note", text: rtl ? `\u2067${words}\u2069` : words, at: [1, 0, 0, 1, x, y], size, fill: ink, align: far !== rtl ? "end" : "start", own });
  const near = (x: number, width: number) => (rtl ? w - x - width : x);

  return Array.from({ length: count }, (_, index): Printed => {
    const marks: Mark[] = [];
    const start = rtl ? w - edge : edge;
    marks.push(text(heading, start, edge + 8, Math.min(9, (w - 2 * edge - 44) / widthOf(heading)), true));
    wrap(before, (w - 2 * edge - 48) / 3.6).slice(0, 2).forEach((line, i) => {
      marks.push(text(line, start, edge + 14.5 + i * 4.6, 3.6));
    });
    if (count > 1) marks.push(text(pageWords(index + 1, count), w - start, h - edge + 1, 2.7, false, true));

    // The finished model, so that the reader knows where this is going.
    const { seen } = standScene(model, usualView(design.shape));
    const box = boxOf(seen.flatMap(({ shape }) => shape));
    const scale = Math.min(38 / box.w, (top - edge - 3) / box.h);
    const at = near(w - edge - 38, 38) + 19;
    marks.push({ kind: "group", at: [scale, 0, 0, scale, at - (box.x + box.w / 2) * scale, edge + (top - edge - 3) / 2 - 2 - (box.y + box.h / 2) * scale], marks: sceneMarks(model, seen, { outline: 0.2 / scale, white: design.lowInk }) });

    net.steps.slice(index * perPage, (index + 1) * perPage).forEach((_, i) => {
      const step = index * perPage + i;
      const x = near(edge + (i % columns) * (wide + across), wide);
      const y = top + Math.floor(i / columns) * (high + between);
      const from = rtl ? x + wide : x;
      const number = String(net.seams[net.steps[step].seam].number);
      marks.push({ kind: "path", layer: "note", d: `M${x.toFixed(2)} ${y.toFixed(2)}h${wide.toFixed(2)}`, line: ink, width: 0.35 });
      marks.push({ kind: "text", layer: "note", text: number, at: [1, 0, 0, 1, from, y + 8.4], size: 8, fill: ink, align: rtl ? "end" : "start" });
      const indent = widthOf(number) * 8 + 3;
      const words = sentence(step);
      const lines = [2.9, 2.5].map((size) => ({ size, lines: wrap(words, (wide - indent) / size) })).find(({ lines }) => lines.length < 4) ?? { size: 2.3, lines: wrap(words, (wide - indent) / 2.3) };
      lines.lines.slice(0, 4).forEach((line, row) => {
        marks.push(text(line, rtl ? from - indent : from + indent, y + 4.1 + row * lines.size * 1.22, lines.size));
      });
      marks.push({ kind: "group", at: [1, 0, 0, 1, x, y + head], clip: { x, y: y + head, w: wide, h: high - head }, marks: stepMarks(model, step, 0.42, { w: wide, h: high - head }) });
    });
    return { w, h, marks };
  });
}
