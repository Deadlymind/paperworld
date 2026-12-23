// Lays the parts of a net on real paper: as few sheets as possible, or one large net over sheets that are taped together.
import type { Solid } from "./mesh";
import { bareIn, grow, type Net, paperIn, type Plan, plansFor, type Room, turnToFit, unfold } from "./unfold";
import { areaOf, type Box, boxOf, compose, type Matrix, overlaps, type Point, through, turn } from "./vec";

type CutPaper = "A4" | "Letter" | "A3";
export type PaperName = CutPaper | "Full";
/** Width and height in millimetres. */
export const paperSizes: Record<CutPaper, readonly [number, number]> = { A4: [210, 297], Letter: [215.9, 279.4], A3: [297, 420] };
export const paperNames: readonly PaperName[] = ["A4", "Letter", "A3", "Full"];
/** Most printers leave a rim of up to 6 mm white. */
export const rim = 8;
/** The strip at the bottom with the ruler and the key to the lines. */
export const foot = 14;
/** What two taped sheets have in common. The line where one of them is cut and laid on the other runs in the middle. */
export const overlap = 8;
const gap = 4;

export type Placement = { part: number; at: Matrix };
export type Page = {
  w: number;
  h: number;
  placements: Placement[];
  /** Set when a part runs over several sheets. The joints of every such part have letters of their own, from `first` on. */
  tile?: { column: number; row: number; columns: number; rows: number; first: number };
};
export type Layout = {
  net: Net;
  pages: Page[];
  /** Whether sheets have to be taped together. */
  taped: boolean;
  /** Share of the paper that ends up in the model, 0 to 1. */
  use: number;
};
export type Making = { height: number; tab: number; paper: PaperName; split: boolean };

/** Where the net may lie on a page. */
export const roomOf = ({ w, h }: { w: number; h: number }): Box => ({ x: rim, y: rim, w: w - 2 * rim, h: h - rim - foot });
/** Where a page shows its share of the net: up to the line where it is cut and laid on the sheet before it. */
export function windowOf(page: Pick<Page, "w" | "h" | "tile">): Box {
  const { x, y, w, h } = roomOf(page);
  const [left, top] = [page.tile?.column ? overlap / 2 : 0, page.tile?.row ? overlap / 2 : 0];
  return { x: x + left, y: y + top, w: w - left, h: h - top };
}
/** How many joints there are between the sheets of one part. */
const jointsIn = ({ columns, rows }: { columns: number; rows: number }): number => rows * (columns - 1) + columns * (rows - 1);

const pointsOf = (net: Net, part: number): Point[] => [
  ...net.parts[part].faces.flatMap((id) => net.faces[id].poly),
  ...net.tabs.filter((tab) => net.faces[tab.face].part === part).flatMap((tab) => tab.poly),
];
const fits = (box: Box, room: Room) => box.w <= room.width + 1e-6 && box.h <= room.height + 1e-6;
const boxAt = (points: readonly Point[], angle: number): Box => boxOf(angle ? points.map((point) => through(turn(angle), point)) : points);
/** Turned, then moved so that its box starts at x, y. */
const placeAt = (points: readonly Point[], angle: number, x: number, y: number): Matrix => {
  const box = boxAt(points, angle);
  return compose([1, 0, 0, 1, x - box.x, y - box.y], turn(angle));
};

/** Puts boxes side by side, largest first, each as far up as it goes. */
function pack(parts: Point[][], room: Room): { page: number; angle: number; box: Box }[] | undefined {
  const pages: Box[][] = [];
  const result: { page: number; angle: number; box: Box }[] = [];
  const order = parts.map((_, index) => index).sort((a, b) => {
    const [x, y] = [boxOf(parts[a]), boxOf(parts[b])];
    return y.w * y.h - x.w * x.h;
  });
  for (const index of order) {
    const shapes = [...new Set([0, 90, turnToFit(parts[index], room) ?? 0])].map((angle) => ({ angle, box: boxAt(parts[index], angle) })).filter(({ box }) => fits(box, room));
    if (!shapes.length) return undefined;
    let done = false;
    for (let page = 0; page <= pages.length && !done; page += 1) {
      const taken = pages[page] ?? [];
      const spots: Point[] = [[0, 0], ...taken.flatMap((box): Point[] => [[box.x + box.w + gap, box.y], [box.x, box.y + box.h + gap], [box.x + box.w + gap, 0], [0, box.y + box.h + gap]])];
      let best: { angle: number; box: Box; cost: number } | undefined;
      for (const { angle, box } of shapes) {
        for (const [x, y] of spots) {
          if (x + box.w > room.width + 1e-6 || y + box.h > room.height + 1e-6) continue;
          if (taken.some((other) => x < other.x + other.w + gap - 1e-6 && other.x < x + box.w + gap - 1e-6 && y < other.y + other.h + gap - 1e-6 && other.y < y + box.h + gap - 1e-6)) continue;
          const cost = (y + box.h) * 1.4 + (x + box.w) + (angle === 0 ? 0 : 6);
          if (!best || cost < best.cost) best = { angle, box: { x, y, w: box.w, h: box.h }, cost };
        }
      }
      if (!best) continue;
      if (!pages[page]) pages[page] = taken;
      taken.push(best.box);
      result[index] = { page, angle: best.angle, box: best.box };
      done = true;
    }
  }
  return result;
}

/** One net on one sheet, upright if possible, or undefined. */
function onOne(net: Net, w: number, h: number): Page | undefined {
  if (net.parts.length > 1) return undefined;
  const points = pointsOf(net, 0);
  const box = boxOf(points);
  for (const [pw, ph] of box.w > box.h * 1.1 ? [[h, w], [w, h]] : [[w, h], [h, w]]) {
    const room = roomOf({ w: pw, h: ph });
    if (fits(box, { width: room.w, height: room.h })) return { w: pw, h: ph, placements: [{ part: 0, at: placeAt(points, 0, room.x + (room.w - box.w) / 2, room.y + (room.h - box.h) / 2) }] };
  }
  const room = roomOf({ w, h });
  const angle = turnToFit(points, { width: room.w, height: room.h });
  if (angle === undefined) return undefined;
  const turned = boxAt(points, angle);
  return { w, h, placements: [{ part: 0, at: placeAt(points, angle, room.x + (room.w - turned.w) / 2, room.y + (room.h - turned.h) / 2) }] };
}

/** Parts that each fit on one sheet, side by side, or undefined when one is too large. */
function onMany(net: Net, w: number, h: number, which: readonly number[] = net.parts.map((_, part) => part)): Page[] | undefined {
  const room = roomOf({ w, h });
  const parts = which.map((part) => pointsOf(net, part));
  const packed = pack(parts, { width: room.w, height: room.h });
  if (!packed) return undefined;
  const count = Math.max(-1, ...packed.map((one) => one.page)) + 1;
  return Array.from({ length: count }, (_, page) => {
    const here = packed.flatMap((one, index) => (one.page === page ? [{ ...one, index }] : []));
    const wide = Math.max(...here.map(({ box }) => box.x + box.w));
    const deep = Math.max(...here.map(({ box }) => box.y + box.h));
    const [dx, dy] = [room.x + (room.w - wide) / 2, room.y + (room.h - deep) / 2];
    return { w, h, placements: here.map(({ index, angle, box }) => ({ part: which[index], at: placeAt(parts[index], angle, box.x + dx, box.y + dy) })) };
  });
}

/** Parts that are larger than a sheet run over several, one part after the other. All others lie on sheets of their own. */
function onTiles(net: Net, w: number, h: number): Page[] {
  const pages: Page[] = [];
  const small: number[] = [];
  let first = 0;
  net.parts.forEach((_, part) => {
    if (onMany(net, w, h, [part])) {
      small.push(part);
      return;
    }
    const tiles = overSheets(net, part, w, h, first);
    pages.push(...tiles);
    if (tiles[0]?.tile) first += jointsIn(tiles[0].tile);
  });
  return [...pages, ...(onMany(net, w, h, small) ?? [])];
}

/** One part over several sheets. Sheets that would stay empty are left out. */
function overSheets(net: Net, part: number, w: number, h: number, first: number): Page[] {
  let best: Page[] = [];
  const all = pointsOf(net, part);
  const pieces = [...net.parts[part].faces.flatMap((id) => net.faces[id].pieces), ...net.tabs.filter((tab) => net.faces[tab.face].part === part).map((tab) => tab.poly)];
  for (const angle of [0, 90]) {
    for (const [pw, ph] of [[w, h], [h, w]]) {
      const room = roomOf({ w: pw, h: ph });
      const box = boxAt(all, angle);
      const [stepX, stepY] = [room.w - overlap, room.h - overlap];
      const [columns, rows] = [Math.max(1, Math.ceil((box.w - overlap) / stepX)), Math.max(1, Math.ceil((box.h - overlap) / stepY))];
      const at = placeAt(all, angle, room.x + (columns * stepX + overlap - box.w) / 2, room.y + (rows * stepY + overlap - box.h) / 2);
      const shapes = pieces.map((piece) => piece.map((point) => through(at, point)));
      const pages: Page[] = [];
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const [dx, dy] = [column * stepX, row * stepY];
          const page: Page = { w: pw, h: ph, placements: [{ part, at: compose([1, 0, 0, 1, -dx, -dy], at) }], tile: { column, row, columns, rows, first } };
          const shown = windowOf(page);
          const [left, top, right, bottom] = [shown.x + dx, shown.y + dy, shown.x + shown.w + dx, shown.y + shown.h + dy];
          const window: Point[] = [[left, top], [right, top], [right, bottom], [left, bottom]];
          if (shapes.some((shape) => overlaps(shape, window, 0.2))) pages.push(page);
        }
      }
      if (!best.length || pages.length < best.length) best = pages;
    }
  }
  return best;
}

const shareOf = (net: Net, pages: readonly Page[]) => Math.min(1, paperIn(net) / pages.reduce((sum, page) => sum + page.w * page.h, 0));

type Sized = Making & { paper: CutPaper };
/** Whether the faces are too much for one sheet, even without any waste. */
const tooMuch = (solid: Solid, { height, paper }: Sized): boolean => {
  const room = roomOf({ w: paperSizes[paper][0], h: paperSizes[paper][1] });
  return solid.flats.reduce((sum, flat) => sum + areaOf(flat), 0) * height * height > room.w * room.h;
};

/** The model in one piece on one sheet, or undefined. A slightly larger net can still be the one that fits. */
function inOnePiece(solid: Solid, making: Sized): { net: Net; pages: Page[] } | undefined {
  if (tooMuch(solid, making)) return undefined;
  const { height, tab, paper } = making;
  for (const plan of plansFor(solid).slice(0, 6)) {
    const net = unfold(solid, { height, tab, plan });
    const page = onOne(net, ...paperSizes[paper]);
    if (page) return { net, pages: [page] };
  }
  return undefined;
}

/** Cut into parts that each fit on a sheet. Undefined when a single face is too large. */
function inParts(solid: Solid, { height, tab, paper }: Sized): { net: Net; pages: Page[] } | undefined {
  const [w, h] = paperSizes[paper];
  const room = roomOf({ w, h });
  // Tabs stand out on all sides, so the faces get a little less.
  const inner: Room = { width: room.w - 2 * tab, height: room.h - 2 * tab };
  let best: { net: Net; pages: Page[] } | undefined;
  for (const plan of fewestParts(solid, plansFor(solid), height, inner)) {
    const net = unfold(solid, { height, tab, plan, room: inner });
    const pages = onMany(net, w, h);
    // On as many sheets, the one that needs the least tape.
    if (pages && (!best || pages.length < best.pages.length || (pages.length === best.pages.length && bareIn(net) < bareIn(best.net)))) best = { net, pages };
  }
  return best;
}

/** A model whose net falls into pieces by itself, such as two bodies in one file, needs no tape while each of them fits on a sheet. */
function inPieces(solid: Solid, { height, tab, paper }: Sized): { net: Net; pages: Page[] } | undefined {
  const net = unfold(solid, { height, tab, plan: plansFor(solid)[0] });
  const pages = net.parts.length > 1 ? onMany(net, ...paperSizes[paper]) : undefined;
  return pages && { net, pages };
}

export function layOut(solid: Solid, making: Making): Layout {
  const { height, tab, paper } = making;
  const finish = (net: Net, pages: Page[], taped = false): Layout => ({ net, pages, taped, use: shareOf(net, pages) });
  const net = () => unfold(solid, { height, tab, plan: plansFor(solid)[0] });
  if (paper === "Full") {
    const whole = net();
    const parts = whole.parts.map((_, part) => boxOf(pointsOf(whole, part)));
    const wide = parts.reduce((sum, box) => sum + box.w + gap, -gap);
    const deep = Math.max(...parts.map((box) => box.h));
    // Never narrower than the ruler and the key to the lines.
    const page: Page = { w: Math.max(wide + 2 * rim, 190), h: deep + rim + foot, placements: [] };
    let x = (page.w - wide) / 2;
    parts.forEach((box, part) => {
      page.placements.push({ part, at: [1, 0, 0, 1, x - box.x, rim - box.y] });
      x += box.w + gap;
    });
    return finish(whole, [page]);
  }
  const sized = { ...making, paper };
  const laid = inOnePiece(solid, sized) ?? (making.split ? inParts : inPieces)(solid, sized);
  if (laid) return finish(laid.net, laid.pages);
  const whole = net();
  return finish(whole, onTiles(whole, ...paperSizes[paper]), true);
}

function fewestParts(solid: Solid, plans: readonly Plan[], height: number, room: Room): Plan[] {
  const some = solid.faces.length > 120 ? plans.slice(0, 2) : plans.slice(0, 8);
  const counted = some.map((plan) => ({ plan, parts: Math.max(...grow(solid, plan.root, plan.way, height, room).map((one) => one.part)) + 1 }));
  const least = Math.min(...counted.map(({ parts }) => parts));
  return counted.filter(({ parts }) => parts === least).map(({ plan }) => plan);
}

/** The tallest the model can be and still need only one sheet, to the half millimetre. */
export function tallestOnOne(solid: Solid, making: Making, lowest: number, highest: number): number | undefined {
  const { paper } = making;
  if (paper === "Full") return highest;
  const single = (height: number): boolean => {
    const sized = { ...making, paper, height };
    if (tooMuch(solid, sized)) return false;
    return Boolean(inOnePiece(solid, sized)) || (making.split ? inParts : inPieces)(solid, sized)?.pages.length === 1;
  };
  if (!single(lowest)) return undefined;
  let [low, high] = [lowest, highest];
  if (single(highest)) return highest;
  while (high - low > 0.5) {
    const middle = (low + high) / 2;
    if (single(middle)) low = middle;
    else high = middle;
  }
  return Math.floor(low * 2) / 2;
}
