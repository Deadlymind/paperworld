// One drawing for screen, print, SVG and PDF: a list of outlines and texts in millimetres.
import { contrast } from "./colour";
import { type FaceArt, type Label, type Model, widthOf } from "./design";
import { far } from "./exact";
import { outlineOf } from "./patterns";
import { foot, overlap, type Page, rim, roomOf } from "./sheets";
import type { Net, Side } from "./unfold";
import { type Box, type Matrix, type Point, still } from "./vec";

export type Layer = "colour" | "fold" | "cut" | "note";
export type Mark =
  | { kind: "path"; layer: Layer; d: string; fill?: string; line?: string; width?: number; dash?: readonly number[] }
  | { kind: "text"; layer: Layer; text: string; at: Matrix; size: number; fill: string; align: "start" | "middle" | "end"; /** Typed by the visitor. */ own?: boolean }
  | { kind: "group"; at: Matrix; clip?: Box; marks: Mark[] };

export const ink = "#17324d";
export const dashes = { away: [2.6, 1.3], towards: [3.4, 1, 0.5, 1] } as const;
const cutWidth = 0.25;
const foldWidth = 0.22;
/** Colour runs this far over the cutting line, so a cut slightly off leaves no white rim. */
const bleed = 0.9;

const nameOf = ({ face, side }: { face: number; side: number }) => `${face}/${side}`;

/** The one line around a part with its tabs, as scissors go. */
export function cutLine(net: Net, part: number): Point[] {
  const kids = new Map(net.folds.map((fold) => [nameOf(fold.parent), fold.child]));
  const flaps = new Map(net.tabs.map((tab) => [nameOf(tab), tab.poly]));
  const line: Point[] = [];
  const put = (point: Point) => {
    const last = line[line.length - 1];
    if (!last || far(point[0] - last[0], point[1] - last[1]) > 1e-4) line.push(point);
  };
  const walk = (face: number, first: number, count: number) => {
    const { poly } = net.faces[face];
    for (let i = 0; i < count; i += 1) {
      const side = (first + i) % poly.length;
      put(poly[side]);
      const kid = kids.get(nameOf({ face, side }));
      if (kid) walk(kid.face, kid.side + 1, net.faces[kid.face].poly.length - 1);
      else for (const point of (flaps.get(nameOf({ face, side })) ?? []).slice(1, 3)) put(point);
    }
  };
  const { root } = net.parts[part];
  walk(root, 0, net.faces[root].poly.length);
  return line;
}

const lineOf = ({ a, b }: Side): string => `M${short(a[0])} ${short(a[1])}L${short(b[0])} ${short(b[1])}`;
const short = (value: number): string => String(Math.round(value * 100) / 100);

/** A number that stands along an edge: inside the face, or on the tab when `out` is set. */
function numberAt({ a, b }: Side, off: number, size: number): Matrix {
  const length = far(b[0] - a[0], b[1] - a[1]) || 1;
  let [c, s] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  // The face lies to the left of its edge, where y points down.
  const middle: Point = [(a[0] + b[0]) / 2 + s * off, (a[1] + b[1]) / 2 - c * off];
  // Never upside down.
  if (c < -0.02 || (Math.abs(c) <= 0.02 && s > 0)) [c, s] = [-c, -s];
  return [c, s, -s, c, middle[0] - s * size * 0.36, middle[1] + c * size * 0.36];
}

/** Ink or white: whichever shows better on both papers it runs between. */
const lineOn = (one: string, other: string): string => (Math.min(contrast(ink, one), contrast(ink, other)) >= Math.min(contrast("#ffffff", one), contrast("#ffffff", other)) ? ink : "#ffffff");

/** A patch of plain paper under a number, so a pattern does not cross it. */
function patch([a, b, c, d, e, f]: Matrix, text: string, size: number): string {
  const [w, h] = [(widthOf(text) * size) / 2 + size * 0.12, size * 0.5];
  const y = -size * 0.36;
  return outlineOf(([[-w, y - h], [w, y - h], [w, y + h], [-w, y + h]] as const).map(([x, v]): Point => [a * x + c * v + e, b * x + d * v + f]));
}

/** Where to write a word so that its middle, and not its baseline, sits at its place. */
export const wordAt = ({ at: [a, b, c, d, e, f], size }: Pick<Label, "at" | "size">): Matrix => [a, b, c, d, e + c * size * 0.35, f + d * size * 0.35];

const flipped: Readonly<Record<string, string>> = { 6: "9", 9: "6" };
/** 6 and 9, 16 and 91: read upside down they are other numbers, so they get a line below. */
export const needsLine = (number: number): boolean => {
  const text = String(number);
  if (!/^[01689]+$/.test(text)) return false;
  const turned = [...text].reverse().map((digit) => flipped[digit] ?? digit).join("");
  return turned !== text && turned[0] !== "0";
};
/** The line below a number that starts at the middle of its baseline. */
export function underline([a, b, c, d, e, f]: Matrix, text: string, size: number): string {
  const half = (widthOf(text) * size) / 2.1;
  const y = size * 0.14;
  return `M${short(-half * a + y * c + e)} ${short(-half * b + y * d + f)}L${short(half * a + y * c + e)} ${short(half * b + y * d + f)}`;
}

export type Dress = { lowInk: boolean; numbers: boolean; folds: boolean };

/** Everything printed on one part, in the coordinates of the net. */
export function partMarks(net: Net, part: number, art: readonly FaceArt[], { lowInk, numbers, folds }: Dress): Mark[] {
  const marks: Mark[] = [];
  const { faces } = net.parts[part];
  const mine = new Set(faces);
  const tabs = net.tabs.filter((tab) => mine.has(tab.face));
  if (!lowInk) {
    for (const id of faces) marks.push({ kind: "path", layer: "colour", d: outlineOf(net.faces[id].poly), line: art[id].fill, width: bleed * 2 });
    for (const id of faces) {
      const { fill, pattern } = art[id];
      // The thin line closes the hairline gap that screens show between two neighbours.
      marks.push({ kind: "path", layer: "colour", d: outlineOf(net.faces[id].poly), fill, line: fill, width: 0.12 });
      if (pattern) marks.push({ kind: "path", layer: "colour", d: pattern.d, fill: pattern.colour });
    }
  }
  if (folds) {
    for (const fold of net.folds) {
      if (!mine.has(fold.child.face) || Math.abs(fold.angle) < 0.009) continue;
      marks.push({ kind: "path", layer: "fold", d: lineOf(fold.parent), line: lowInk ? ink : lineOn(art[fold.parent.face].fill, art[fold.child.face].fill), width: foldWidth, dash: fold.angle > 0 ? dashes.away : dashes.towards });
    }
    for (const tab of tabs) {
      const { angle, ends } = net.seams[tab.seam];
      const end = ends[0].face === tab.face && ends[0].side === tab.side ? ends[0] : ends[1];
      if (Math.abs(angle) >= 0.009) marks.push({ kind: "path", layer: "fold", d: lineOf(end), line: ink, width: foldWidth, dash: angle > 0 ? dashes.away : dashes.towards });
    }
  }
  marks.push({ kind: "path", layer: "cut", d: outlineOf(cutLine(net, part)), line: ink, width: cutWidth });
  if (numbers) {
    for (const seam of net.seams) {
      for (const end of seam.ends) {
        if (!mine.has(end.face)) continue;
        const { tab, length } = seam;
        const onTab = tab?.face === end.face && tab.side === end.side ? tab : null;
        const deep = onTab ? depthOf(onTab.poly) : 0;
        const size = onTab ? Math.min(2.9, deep * 0.62, length * 0.3) : Math.min(2.9, length * 0.24);
        if (size < 0.9) continue;
        const at = onTab ? numberAt(end, -deep / 2, size) : numberAt(end, size * 0.95, size);
        const text = String(seam.number);
        if (!onTab && !lowInk && art[end.face].pattern) marks.push({ kind: "path", layer: "colour", d: patch(at, text, size), fill: art[end.face].fill });
        const colour = onTab || lowInk ? ink : art[end.face].faint;
        marks.push({ kind: "text", layer: "note", text, at, size, fill: colour, align: "middle" });
        if (needsLine(seam.number)) marks.push({ kind: "path", layer: "note", d: underline(at, text, size), line: colour, width: size * 0.09 });
      }
    }
  }
  for (const id of faces) {
    const { label, fill, pattern, ink: own } = art[id];
    if (!label) continue;
    if (pattern && !lowInk) marks.push({ kind: "path", layer: "colour", d: label.room, fill });
    marks.push({ kind: "text", layer: "colour", text: label.text, at: wordAt(label), size: label.size, fill: lowInk ? ink : own, align: "middle", own: true });
  }
  return marks;
}

const depthOf = ([a, m, , b]: readonly Point[]): number => Math.abs((b[0] - a[0]) * (m[1] - a[1]) - (b[1] - a[1]) * (m[0] - a[0])) / (far(b[0] - a[0], b[1] - a[1]) || 1);

/** Texts on the rim of a sheet, already in the visitor's language. */
export type Words = {
  title: string;
  cut: string;
  away: string;
  towards: string;
  glue: string;
  ruler: string;
  /** "Sheet 1 of 3" */
  sheet: (number: number, count: number) => string;
};

const noteSize = 2.7;
/** As much of a text as fits into a length in millimetres. */
function shortened(text: string, room: number): string {
  // Capitals and digits are a little wider than the letters the estimate is made for.
  const most = room / (noteSize * 1.12);
  if (widthOf(text) <= most) return text;
  const letters = [...text];
  while (letters.length && widthOf(letters.join("")) > most - 1) letters.pop();
  return `${letters.join("").trimEnd()}…`;
}
/** The strip at the bottom: a line to check the scale, and what each kind of line means. */
function footMarks(page: Page, number: number, count: number, model: Model, words: Words): Mark[] {
  const marks: Mark[] = [];
  const y = page.h - foot + 4.2;
  const put = (text: string, x: number, at: number, align: "start" | "end" = "start", own = false) => marks.push({ kind: "text", layer: "note", text, at: [1, 0, 0, 1, x, at], size: noteSize, fill: ink, align, own });
  let ruler = `M${rim} ${short(y)}h50`;
  for (let i = 0; i <= 5; i += 1) ruler += `M${rim + i * 10} ${short(y - (i % 5 ? 1.1 : 2))}V${short(y)}`;
  marks.push({ kind: "path", layer: "note", d: ruler, line: ink, width: 0.25 });
  put(words.ruler, rim, y + 4);

  const { net, design } = model;
  const here = new Set(page.placements.flatMap(({ part }) => net.parts[part].faces));
  const bent = [...net.folds.filter((fold) => here.has(fold.child.face)), ...net.seams.filter((seam) => seam.tab && here.has(seam.tab.face))].map((one) => one.angle);
  const key: [string, readonly number[] | undefined | "tab"][] = [[words.cut, undefined]];
  if (design.folds && bent.some((angle) => angle >= 0.009)) key.push([words.away, dashes.away]);
  if (design.folds && bent.some((angle) => angle <= -0.009)) key.push([words.towards, dashes.towards]);
  if (net.tabs.length) key.push([words.glue, "tab"]);
  let x = rim + 58;
  for (const [word, line] of key) {
    if (line === "tab") marks.push({ kind: "path", layer: "note", d: `M${short(x)} ${short(y)}l1.6-2.2h5l1.6 2.2Z`, line: ink, width: 0.25 });
    else marks.push({ kind: "path", layer: "note", d: `M${short(x)} ${short(y - 0.9)}h8.6`, line: ink, width: 0.3, dash: line });
    put(word, x + 10, y);
    x += 14 + widthOf(word) * noteSize * 0.98;
  }
  const place = words.sheet(number, count);
  put(place, page.w - rim, y + 4, "end");
  put(shortened(words.title, page.w - 2 * rim - 62 - widthOf(place) * noteSize), rim + 58, y + 4, "start", true);
  return marks;
}

/** Where taped sheets meet: a thin line to lay the next sheet on, and the same letter on both sides. */
function tileMarks({ w, h, tile }: Page): Mark[] {
  if (!tile) return [];
  const { x, y, w: wide, h: high } = roomOf({ w, h });
  const { column, row, columns, rows } = tile;
  const marks: Mark[] = [];
  const letter = (index: number) => (index >= 26 ? String.fromCharCode(64 + Math.floor(index / 26)) : "") + String.fromCharCode(65 + (index % 26));
  const across = (at: number, below: number) => letter(below * (columns - 1) + at);
  const down = (at: number, below: number) => letter(rows * (columns - 1) + below * columns + at);
  const line = (d: string) => marks.push({ kind: "path", layer: "note", d, line: ink, width: 0.18, dash: [0.6, 1.2] });
  const put = (text: string, at: Point) => marks.push({ kind: "text", layer: "note", text, at: [1, 0, 0, 1, at[0], at[1] + 1.4], size: 4, fill: ink, align: "middle" });
  const half = overlap / 2;
  if (column > 0) {
    line(`M${short(x + overlap)} ${y}v${short(high)}`);
    put(across(column - 1, row), [x + half, y + high / 2]);
  }
  if (column < columns - 1) {
    line(`M${short(x + wide - overlap)} ${y}v${short(high)}`);
    put(across(column, row), [x + wide - half, y + high / 2]);
  }
  if (row > 0) {
    line(`M${x} ${short(y + overlap)}h${short(wide)}`);
    put(down(column, row - 1), [x + wide / 2, y + half]);
  }
  if (row < rows - 1) {
    line(`M${x} ${short(y + high - overlap)}h${short(wide)}`);
    put(down(column, row), [x + wide / 2, y + high - half]);
  }
  return marks;
}

export function pageMarks(model: Model, index: number, words: Words): Mark[] {
  const page = model.layout.pages[index];
  const { net, design, art } = model;
  const parts: Mark[] = page.placements.map(({ part, at }) => ({ kind: "group", at, marks: partMarks(net, part, art, design) }));
  const room = roomOf(page);
  return [...(page.tile ? [{ kind: "group" as const, at: still, clip: room, marks: parts }] : parts), ...tileMarks(page), ...footMarks(page, index + 1, model.layout.pages.length, model, words)];
}
