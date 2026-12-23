// One drawing for screen, print, SVG and PDF: a list of outlines and texts in millimetres.
import { contrast } from "./colour";
import { type FaceArt, type Label, type Model, widthOf } from "./design";
import { far } from "./exact";
import { outlineOf } from "./patterns";
import { foot, overlap, type Page, rim, roomOf, windowOf } from "./sheets";
import { bends, type Net, type Side, type Tab } from "./unfold";
import { type Box, contains, type Matrix, overlaps, type Point, still } from "./vec";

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

/** The corners of the place that a number takes. */
function placeOf([a, b, c, d, e, f]: Matrix, text: string, size: number): Point[] {
  const [w, h] = [(widthOf(text) * size) / 2 + size * 0.12, size * 0.5];
  const y = -size * 0.36;
  return ([[-w, y - h], [w, y - h], [w, y + h], [-w, y + h]] as const).map(([x, v]): Point => [a * x + c * v + e, b * x + d * v + f]);
}

const largest = 2.9;
type Printed = { seam: number; face: number; onTab: boolean; text: string; at: Matrix; size: number };
const written = new WeakMap<Net, readonly Printed[]>();
/** Every number twice, as large as it fits: on its tab, or on its face beside the edge and clear of the other numbers there. */
export function numbersOn(net: Net): readonly Printed[] {
  const had = written.get(net);
  if (had) return had;
  const all = net.seams.flatMap(({ number, tab, ends }, seam) =>
    ends.map((end) => {
      const text = String(number);
      const onTab = tab?.face === end.face && tab.side === end.side ? tab : null;
      const poly = onTab ? onTab.poly : net.faces[end.face].poly;
      const deep = onTab ? depthOf(onTab) : 0;
      const place = (size: number) => (onTab ? numberAt(end, -deep / 2, size) : numberAt(end, size * 0.95, size));
      let size = largest;
      while (size > 0.6 && !placeOf(place(size), text, size).every((corner) => contains(poly, corner))) size *= 0.95;
      return { seam, face: end.face, onTab: Boolean(onTab), text, size, place };
    }),
  );
  for (const id of net.faces.keys()) {
    const here = all.filter(({ face, onTab }) => face === id && !onTab);
    here.forEach((one, i) => {
      for (const other of here.slice(i + 1)) {
        const [a, b] = one.size > other.size ? [one, other] : [other, one];
        // The larger one gives way first.
        while (a.size > 0.6 && overlaps(placeOf(a.place(a.size), a.text, a.size), placeOf(b.place(b.size), b.text, b.size))) {
          a.size *= 0.95;
          if (a.size < b.size) b.size = a.size;
        }
      }
    });
  }
  const done = all.map(({ place, ...one }): Printed => ({ ...one, at: place(one.size) }));
  written.set(net, done);
  return done;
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
      if (!mine.has(fold.child.face) || !bends(fold)) continue;
      marks.push({ kind: "path", layer: "fold", d: lineOf(fold.parent), line: lowInk ? ink : lineOn(art[fold.parent.face].fill, art[fold.child.face].fill), width: foldWidth, dash: fold.angle > 0 ? dashes.away : dashes.towards });
    }
    for (const tab of tabs) {
      const { angle, ends } = net.seams[tab.seam];
      const end = ends[0].face === tab.face && ends[0].side === tab.side ? ends[0] : ends[1];
      if (bends({ angle })) marks.push({ kind: "path", layer: "fold", d: lineOf(end), line: ink, width: foldWidth, dash: angle > 0 ? dashes.away : dashes.towards });
    }
  }
  marks.push({ kind: "path", layer: "cut", d: outlineOf(cutLine(net, part)), line: ink, width: cutWidth });
  if (numbers) {
    for (const { seam, face, onTab, text, at, size } of numbersOn(net)) {
      if (!mine.has(face)) continue;
      // Plain paper under it, so that a pattern does not cross it.
      if (!onTab && !lowInk && art[face].pattern) marks.push({ kind: "path", layer: "colour", d: outlineOf(placeOf(at, text, size)), fill: art[face].fill });
      const colour = onTab || lowInk ? ink : art[face].faint;
      marks.push({ kind: "text", layer: "note", text, at, size, fill: colour, align: "middle" });
      if (needsLine(net.seams[seam].number)) marks.push({ kind: "path", layer: "note", d: underline(at, text, size), line: colour, width: size * 0.09 });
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

const depthOf = ({ poly: [a, m, , b] }: Tab): number => Math.abs((b[0] - a[0]) * (m[1] - a[1]) - (b[1] - a[1]) * (m[0] - a[0])) / (far(b[0] - a[0], b[1] - a[1]) || 1);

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
  /** What to do where sheets are taped together: cut this one, and lay it on the line with this letter on that sheet. */
  joint: (letter: string, sheet: number) => string;
};

const noteSize = 2.7;
/** How long a text gets, in units of its size. Capitals and digits are a little wider than the letters `widthOf` is made for. */
const roomFor = (text: string): number => widthOf(text) * 1.12;
/** As much of a text as fits into a length in millimetres. */
function shortened(text: string, room: number): string {
  const most = room / (noteSize * 1.12);
  if (widthOf(text) <= most) return text;
  const letters = [...text];
  while (letters.length && widthOf(letters.join("")) > most - 1) letters.pop();
  return `${letters.join("").trimEnd()}…`;
}
/** The strip at the bottom: a line to check the scale, and what each kind of line means. Every language finds room in it. */
function footMarks(page: Page, number: number, count: number, model: Model, words: Words): Mark[] {
  const marks: Mark[] = [];
  // Some printers leave 6 mm white, so the lowest letters end 7 mm above the edge.
  const y = page.h - foot + 3.2;
  const below = y + 3.2;
  const put = (text: string, x: number, at: number, align: "start" | "end" = "start", own = false, size = noteSize) => marks.push({ kind: "text", layer: "note", text, at: [1, 0, 0, 1, x, at], size, fill: ink, align, own });
  let ruler = `M${rim} ${short(y)}h50`;
  for (let i = 0; i <= 5; i += 1) ruler += `M${rim + i * 10} ${short(y - (i % 5 ? 1.1 : 2))}V${short(y)}`;
  marks.push({ kind: "path", layer: "note", d: ruler, line: ink, width: 0.25 });
  put(words.ruler, rim, below);

  const { net, design } = model;
  const here = new Set(page.placements.flatMap(({ part }) => net.parts[part].faces));
  const bent = [...net.folds.filter((fold) => here.has(fold.child.face)), ...net.seams.filter((seam) => seam.tab && here.has(seam.tab.face))].map((one) => one.angle);
  const key: [string, readonly number[] | undefined | "tab"][] = [[words.cut, undefined]];
  const away = bent.filter((angle) => bends({ angle }));
  if (design.folds && away.some((angle) => angle > 0)) key.push([words.away, dashes.away]);
  if (design.folds && away.some((angle) => angle < 0)) key.push([words.towards, dashes.towards]);
  if (net.tabs.length) key.push([words.glue, "tab"]);
  const start = rim + 58;
  // Long words first take the gaps between them, then all letters get smaller.
  const letters = key.reduce((sum, [word]) => sum + roomFor(word), 0);
  const sizeWith = (around: number) => (page.w - rim - start - around * key.length + 4) / letters;
  const around = sizeWith(14) < noteSize ? 12 : 14;
  const size = Math.min(noteSize, sizeWith(around));
  let x = start;
  for (const [word, line] of key) {
    if (line === "tab") marks.push({ kind: "path", layer: "note", d: `M${short(x)} ${short(y)}l1.4-2.2h4l1.4 2.2Z`, line: ink, width: 0.25 });
    else marks.push({ kind: "path", layer: "note", d: `M${short(x)} ${short(y - 0.9)}h${line ? 7.8 : 6.8}`, line: ink, width: 0.3, dash: line });
    put(word, x + around - 5, y, "start", false, size);
    x += around + roomFor(word) * size;
  }
  const place = words.sheet(number, count);
  put(place, page.w - rim, below, "end");
  const title = Math.max(start, rim + roomFor(words.ruler) * noteSize + 4);
  const room = page.w - rim - title - 4 - roomFor(place) * noteSize;
  if (room > 12) put(shortened(words.title, room), title, below, "start", true);
  return marks;
}

/**
 * Where taped sheets meet: a dotted line with the same letter on both, at the same place of the net. The later
 * sheet is white beyond it, is cut there and laid on the line of the other, whose print goes on underneath.
 */
function tileMarks(pages: readonly Page[], index: number, words: Words): Mark[] {
  const { w, h, tile } = pages[index];
  if (!tile) return [];
  const { x, y, w: wide, h: high } = roomOf({ w, h });
  const { column, row, columns, rows, first } = tile;
  const marks: Mark[] = [];
  /** The sheet beside this one. Where the net is not, there is none. */
  const sheetAt = (right: number, down: number) => pages.findIndex(({ tile: other }) => other?.first === first && other.column === column + right && other.row === row + down);
  const letter = (joint: number) => (joint >= 26 ? String.fromCharCode(64 + Math.floor(joint / 26)) : "") + String.fromCharCode(65 + (joint % 26));
  const across = (at: number) => letter(first + row * (columns - 1) + at);
  const down = (at: number) => letter(first + rows * (columns - 1) + at * columns + column);
  const joint = (d: string, name: string, [cx, cy]: Point) => {
    marks.push({ kind: "path", layer: "note", d, line: ink, width: 0.2, dash: [0.6, 1.2] });
    marks.push({ kind: "path", layer: "note", d: `M${short(cx - 2.4)} ${short(cy - 1.7)}h4.8v3.4h-4.8Z`, fill: "#ffffff" });
    marks.push({ kind: "text", layer: "note", text: name, at: [1, 0, 0, 1, cx, cy + 1.2], size: 3.4, fill: ink, align: "middle" });
  };
  const say = (text: string, room: number, at: Matrix) => marks.push({ kind: "text", layer: "note", text, at, size: Math.min(2.5, room / roomFor(text)), fill: ink, align: "start" });
  const half = overlap / 2;
  const upright = (at: number) => `M${short(at)} ${y}v${short(high)}`;
  const level = (at: number) => `M${x} ${short(at)}h${short(wide)}`;
  // The letters stand near one end of the lines, so that the sentence beside them has the whole length.
  const [near, low] = [x + 24, y + high - 24];
  const [left, right, above, below] = [sheetAt(-1, 0), sheetAt(1, 0), sheetAt(0, -1), sheetAt(0, 1)];
  // On coloured paper the dots need white below them. On the sheet that is cut they run along white paper already.
  for (const d of [...(right >= 0 ? [upright(x + wide - half)] : []), ...(below >= 0 ? [level(y + high - half)] : [])]) marks.push({ kind: "path", layer: "note", d, line: "#ffffff", width: 0.4 });
  if (right >= 0) joint(upright(x + wide - half), across(column), [x + wide - half / 2 + 0.2, low]);
  if (below >= 0) joint(level(y + high - half), down(row), [near, y + high - half / 2 + 0.1]);
  if (left >= 0) {
    joint(upright(x + half), across(column - 1), [x + half / 2 - 0.2, low]);
    say(words.joint(across(column - 1), left + 1), low - y - 10, [0, -1, 1, 0, x + half / 2 + 0.7, low - 5]);
  }
  if (above >= 0) {
    joint(level(y + half), down(row - 1), [near, y + half / 2 - 0.1]);
    say(words.joint(down(row - 1), above + 1), x + wide - near - 10, [1, 0, 0, 1, near + 5, y + half / 2 + 0.8]);
  }
  return marks;
}

export function pageMarks(model: Model, index: number, words: Words): Mark[] {
  const page = model.layout.pages[index];
  const { net, design, art, layout: { pages } } = model;
  const parts: Mark[] = page.placements.map(({ part, at }) => ({ kind: "group", at, marks: partMarks(net, part, art, design) }));
  return [...(page.tile ? [{ kind: "group" as const, at: still, clip: windowOf(page), marks: parts }] : parts), ...tileMarks(pages, index, words), ...footMarks(page, index + 1, pages.length, model, words)];
}
