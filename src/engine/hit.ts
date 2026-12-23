// What lies under the pointer, on the folded model and on the sheets, and which edges belong together.
import type { Model } from "./design";
import { far } from "./exact";
import type { Seen } from "./scene";
import { type Page, windowOf } from "./sheets";
import { bends, type Net, type Side } from "./unfold";
import { areaOf, contains, inverse, type Point, through } from "./vec";

export type Found = { face: number | null; /** An edge of the solid. */ edge: number | null };
export const nothing: Found = { face: null, edge: null };

/** The side of a polygon that is nearest to a point, and how far away it is. */
function nearest(poly: readonly Point[], [x, y]: Point): { side: number; away: number } {
  let best = { side: 0, away: Infinity };
  poly.forEach((a, side) => {
    const b = poly[(side + 1) % poly.length];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const away = far(x - a[0] - dx * t, y - a[1] - dy * t);
    if (away < best.away) best = { side, away };
  });
  return best;
}

/** On a small face an edge has to be closer to count, or the face itself could not be hit. */
const within = (poly: readonly Point[], reach: number): number => Math.min(reach, Math.sqrt(areaOf(poly)) * 0.16);

/** `seen` is sorted from back to front, `reach` is how close to an edge counts as on it. */
export function inScene({ net, solid }: Model, seen: readonly Seen[], point: Point, reach: number): Found {
  for (let i = seen.length - 1; i >= 0; i -= 1) {
    const { key, shape } = seen[i];
    if (!contains(shape, point)) continue;
    const id = Number(key.slice(1));
    if (key[0] === "t") return { face: null, edge: net.seams[id].edge };
    const { side, away } = nearest(shape, point);
    return { face: id, edge: away <= within(shape, reach) ? solid.sides[id][side] : null };
  }
  let best = nothing;
  let least = reach;
  for (const { key, shape } of seen) {
    if (key[0] === "t") continue;
    const { side, away } = nearest(shape, point);
    if (away < least) [best, least] = [{ face: null, edge: solid.sides[Number(key.slice(1))][side] }, away];
  }
  return best;
}

/** Whether a place on a sheet shows the net. Taped sheets show each their share. */
function shows(page: Page, [x, y]: Point): boolean {
  if (!page.tile) return true;
  const window = windowOf(page);
  return x >= window.x && y >= window.y && x <= window.x + window.w && y <= window.y + window.h;
}

/** `point` in millimetres on the sheet. */
export function onSheet({ net, solid, layout }: Model, index: number, point: Point, reach: number): Found {
  const page = layout.pages[index];
  if (!shows(page, point)) return nothing;
  let best = nothing;
  let least = reach;
  for (const { part, at } of page.placements) {
    const local = through(inverse(at), point);
    for (const id of net.parts[part].faces) {
      const { poly } = net.faces[id];
      const { side, away } = nearest(poly, local);
      if (contains(poly, local)) return { face: id, edge: away <= within(poly, reach) ? solid.sides[id][side] : null };
      if (away < least) [best, least] = [{ face: null, edge: solid.sides[id][side] }, away];
    }
    for (const tab of net.tabs) if (net.faces[tab.face].part === part && contains(tab.poly, local)) return { face: null, edge: net.seams[tab.seam].edge };
  }
  return best;
}

export type Partners = {
  edge: number;
  kind: "seam" | "fold" | "rim";
  /** Printed at both ends of a seam. */
  number: number | null;
  /** Where the edge lies on the paper: twice for a seam, and for a fold once for each face. */
  ends: readonly Side[];
  /** In radians, positive away from the printed side. */
  angle: number;
  /** In millimetres. */
  length: number;
};

const lists = new WeakMap<Net, Map<number, Partners>>();
/** What meets at an edge. Undefined between two faces in one plane, where the paper shows nothing. */
export function partnersAt({ net, solid }: Model, edge: number): Partners | undefined {
  let list = lists.get(net);
  if (!list) {
    list = new Map();
    for (const { edge: at, number, ends, angle, length } of net.seams) list.set(at, { edge: at, kind: "seam", number, ends, angle, length });
    for (const { edge: at, parent, child, angle } of net.folds.filter(bends)) list.set(at, { edge: at, kind: "fold", number: null, ends: [parent, child], angle, length: far(parent.b[0] - parent.a[0], parent.b[1] - parent.a[1]) });
    for (const rim of net.rims) {
      const at = solid.sides[rim.face][rim.side];
      list.set(at, { edge: at, kind: "rim", number: null, ends: [rim], angle: 0, length: far(rim.b[0] - rim.a[0], rim.b[1] - rim.a[1]) });
    }
    lists.set(net, list);
  }
  return list.get(edge);
}

/** The sheets on which the middle of a side is printed, counted from 0. */
export function pagesWith({ net, layout }: Model, { face, a, b }: Side): number[] {
  const { part } = net.faces[face];
  return layout.pages.flatMap((page, index) => {
    const placed = page.placements.find((one) => one.part === part);
    return placed && shows(page, through(placed.at, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) ? [index] : [];
  });
}
