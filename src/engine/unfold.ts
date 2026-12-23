// From a solid to flat paper: which faces stay joined, which edges are cut and
// glued again, where the tabs go, and in which order the glue is applied.
import { atan2, far, tan } from "./exact";
import { isFlat, type Solid } from "./mesh";
import { areaOf, type Box, boxOf, contains, cross, outline, overlaps, type Point, sub, through, turn, unit } from "./vec";

/** An edge as it lies on the paper. `a` to `b` runs with the corners of its face. */
export type Side = { face: number; side: number; a: Point; b: Point };
export type Fold = { edge: number; parent: Side; child: Side; angle: number };
export type Tab = { seam: number; face: number; side: number; poly: Point[] };
export type Seam = {
  /** Printed at both edges. Also the place in the order of gluing. */
  number: number;
  edge: number;
  ends: [Side, Side];
  tab: Tab | null;
  angle: number;
  length: number;
};
export type PaperFace = { id: number; part: number; poly: Point[]; pieces: Point[][]; /** The fold it hangs on. */ fold: number | null };
export type Part = { faces: number[]; root: number };
export type Net = {
  faces: PaperFace[];
  folds: Fold[];
  seams: Seam[];
  /** Edges that meet no other face, where the model is open. */
  rims: Side[];
  tabs: Tab[];
  parts: Part[];
  steps: Step[];
  height: number;
};
/** One thing to do with glue: fold these, then join this seam. It "joins parts" when it adds a new one to those in hand. */
export type Step = { seam: number; folds: number[]; joins: "faces" | "parts" };
/** Whether paper is creased here at all, or lies on in the same plane. */
export const bends = ({ angle }: { angle: number }): boolean => Math.abs(angle) >= 0.009;

type Placed = { face: number; part: number; parent: number; parentSide: number; side: number; poly: Point[]; pieces: Point[][]; box: Box };
export type Way = "star" | "belt" | "long";
export type Room = { width: number; height: number };

const apart = (a: Box, b: Box) => a.x > b.x + b.w || b.x > a.x + a.w || a.y > b.y + b.h || b.y > a.y + a.h;
const collide = (a: { pieces: Point[][]; box: Box }, b: { pieces: Point[][]; box: Box }, slack: number) => !apart(a.box, b.box) && a.pieces.some((one) => b.pieces.some((other) => overlaps(one, other, slack)));

/** The smallest quarter-free turn that fits a cloud of points into the room, or undefined. */
export function turnToFit(points: readonly Point[], room: Room): number | undefined {
  const box = boxOf(points);
  if (box.w <= room.width && box.h <= room.height) return 0;
  if (box.w <= room.height && box.h <= room.width) return 90;
  const reach = far(room.width, room.height);
  if (far(box.w, box.h) > reach * 2.2) return undefined;
  const rim = outline(points);
  for (let angle = 3; angle < 180; angle += 3) {
    const turned = boxOf(rim.map((point) => through(turn(angle), point)));
    if (turned.w <= room.width && turned.h <= room.height) return angle;
  }
  return undefined;
}

const corners = new WeakMap<Solid, readonly number[]>();
/**
 * Corners around which the faces nearly fill the circle when they lie flat. If all of them stay joined
 * but for one cut, that cut is a slit without room for a tab. Gives the number of faces there, 0 elsewhere.
 */
function tightCorners(solid: Solid): readonly number[] {
  const had = corners.get(solid);
  if (had) return had;
  const count = solid.points.map(() => 0);
  const free = solid.points.map(() => 2 * Math.PI);
  solid.faces.forEach((face, id) => {
    face.forEach((corner, i) => {
      count[corner] += 1;
      free[corner] -= cornerOf(solid.flats[id], i);
    });
  });
  for (const { a, b, sides } of solid.edges) if (sides.length < 2) free[a] = free[b] = Math.PI;
  const tight = count.map((faces, corner) => (free[corner] < 0.18 ? faces : 0));
  corners.set(solid, tight);
  return tight;
}

/** Lets a net grow from one face, a hinge at a time, and starts a new part whenever nothing more fits. */
export function grow(solid: Solid, root: number, way: Way, height = 1, room?: Room): Placed[] {
  const slack = 0.0004 * height;
  const placed: (Placed | undefined)[] = solid.faces.map(() => undefined);
  const order: Placed[] = [];
  const steep = solid.edges.map(({ a, b, length }) => Math.abs(solid.points[a][1] - solid.points[b][1]) / length);
  const tight = tightCorners(solid);
  const hinges = solid.points.map(() => 0);
  let part = 0;

  const lay = (face: number, side: number, a: Point, b: Point): { poly: Point[]; pieces: Point[][]; box: Box } => {
    // Move the flat face so that its side runs from a to b.
    const flat = solid.flats[face];
    const p = flat[side];
    const q = flat[(side + 1) % flat.length];
    const length = far(q[0] - p[0], q[1] - p[1]);
    const reach = far(b[0] - a[0], b[1] - a[1]);
    const [ex, ey] = [(q[0] - p[0]) / length, (q[1] - p[1]) / length];
    const [fx, fy] = [(b[0] - a[0]) / reach, (b[1] - a[1]) / reach];
    const c = (ex * fx + ey * fy) * height;
    const s = (ex * fy - ey * fx) * height;
    const poly = flat.map(([x, y]): Point => {
      const [u, v] = [x - p[0], y - p[1]];
      return [a[0] + u * c - v * s, a[1] + u * s + v * c];
    });
    return { poly, pieces: solid.pieces[face].map((piece) => piece.map((i) => poly[i])), box: boxOf(poly) };
  };

  const next = (): number => {
    if (!order.length) return root;
    // The largest face that is left starts the next part.
    let best = -1;
    let most = 0;
    solid.flats.forEach((flat, face) => {
      const area = placed[face] ? 0 : areaOf(flat);
      if (area > most) [best, most] = [face, area];
    });
    return best;
  };

  for (let start = next(); order.length < solid.faces.length; start = next()) {
    const flat = solid.flats[start];
    const wide = far(flat[1][0] - flat[0][0], flat[1][1] - flat[0][1]) * height;
    const first: Placed = { face: start, part, parent: -1, parentSide: -1, side: 0, ...lay(start, 0, [0, 0], [wide, 0]) };
    placed[start] = first;
    order.push(first);
    const mine = [first];
    let rim = first.poly;
    const waiting: { from: Placed; side: number; cost: number; late?: boolean }[] = [];
    let queued = 0;
    const offer = (from: Placed) => {
      solid.sides[from.face].forEach((edge, side) => {
        const { sides, length } = solid.edges[edge];
        if (sides.length < 2) return;
        queued += 1;
        const cost = isFlat(solid.edges[edge]) ? -1e6 : way === "long" ? -length : way === "belt" ? (steep[edge] > 0.68 ? 0 : steep[edge] < 0.3 ? 1 : 2) : 0;
        waiting.push({ from, side, cost: cost + queued * 1e-6 });
      });
    };
    offer(first);
    while (waiting.length) {
      let best = 0;
      for (let i = 1; i < waiting.length; i += 1) if (waiting[i].cost < waiting[best].cost) best = i;
      const [{ from, side, cost, late }] = waiting.splice(best, 1);
      const edge = solid.edges[solid.sides[from.face][side]];
      const there = edge.sides[0].face === from.face && edge.sides[0].side === side ? edge.sides[1] : edge.sides[0];
      if (placed[there.face]) continue;
      // This fold would leave a slit. Perhaps the face can hang on another one, so it waits until nothing else is left.
      if (!late && !isFlat(edge) && [edge.a, edge.b].some((corner) => tight[corner] && hinges[corner] === tight[corner] - 2)) {
        waiting.push({ from, side, cost: cost + 1e5, late: true });
        continue;
      }
      const [a, b] = [from.poly[side], from.poly[(side + 1) % from.poly.length]];
      const laid = lay(there.face, there.side, b, a);
      if (mine.some((other) => collide(laid, other, slack))) continue;
      if (room) {
        const wider = outline([...rim, ...laid.poly]);
        if (turnToFit(wider, room) === undefined) continue;
        rim = wider;
      }
      const child: Placed = { face: there.face, part, parent: from.face, parentSide: side, side: there.side, ...laid };
      placed[there.face] = child;
      hinges[edge.a] += 1;
      hinges[edge.b] += 1;
      order.push(child);
      mine.push(child);
      offer(child);
    }
    part += 1;
  }
  return order;
}

/** How large the net can get in a room of 1 × 1.4, so better nets score higher. One part beats two. */
function worth(placed: readonly Placed[], room: Room): number {
  const parts = placed[placed.length - 1].part + 1;
  let space = 0;
  let fit = Infinity;
  for (let part = 0; part < parts; part += 1) {
    const rim = outline(placed.filter((one) => one.part === part).flatMap((one) => one.poly));
    let best = 0;
    let least = Infinity;
    for (let angle = 0; angle < 180; angle += 6) {
      const box = boxOf(rim.map((point) => through(turn(angle), point)));
      // A net that sits straight is easier to cut, so a tilted one has to be clearly better.
      best = Math.max(best, Math.min(room.width / box.w, room.height / box.h) * (angle % 90 ? 0.93 : 1));
      least = Math.min(least, box.w * box.h);
    }
    fit = Math.min(fit, best);
    space += least;
  }
  return parts === 1 ? 1000 + fit : 500 - parts * 10 + 1 / space;
}

export type Plan = { root: number; way: Way };
/** The best of many nets, best first: every face in turn as the middle, and three ways to grow from it. */
export function searchPlans(solid: Solid): Plan[] {
  const bySize = solid.flats.map((flat, face) => [areaOf(flat), face]).sort((a, b) => b[0] - a[0]).map(([, face]) => face);
  const roots = bySize.slice(0, solid.faces.length <= 64 ? 40 : 5);
  const ways: Way[] = solid.faces.length <= 64 ? ["star", "belt", "long"] : ["long", "star"];
  const tried: { plan: Plan; score: number }[] = [];
  for (const way of ways) for (const root of roots) tried.push({ plan: { root, way }, score: worth(grow(solid, root, way), { width: 1, height: 1.38 }) });
  tried.sort((a, b) => b.score - a.score);
  // An edge without room for a tab has to be closed with tape, so a net without any may be a little smaller.
  const judged: { plan: Plan; score: number }[] = [];
  let most = -Infinity;
  for (const { plan, score } of tried) {
    // They get smaller from here on, and none of them can win any more.
    if (judged.length >= 14 && score <= most) break;
    const less = 1 - 0.06 * bareIn(unfold(solid, { height: 80, tab: 5, plan }));
    judged.push({ plan, score: score > 1000 ? 1000 + (score - 1000) * less : score * less });
    most = Math.max(most, judged[judged.length - 1].score);
  }
  return judged.sort((a, b) => b.score - a.score).map(({ plan }) => plan);
}

/** How many edges have to be closed with tape, because no tab fits beside them or none is wanted. */
export const bareIn = ({ seams }: Pick<Net, "seams">): number => seams.filter(({ tab }) => !tab).length;

const ranked = new WeakMap<Solid, readonly Plan[]>();
/** Takes over plans that somebody has searched for before. */
export const keepPlans = (solid: Solid, plans: readonly Plan[]): void => void ranked.set(solid, plans);
export function plansFor(solid: Solid): readonly Plan[] {
  const known = ranked.get(solid) ?? searchPlans(solid);
  ranked.set(solid, known);
  return known;
}

type Loose = { edge: number; faces: [number, number]; path: number[] | undefined; length: number; corners: [number, number]; parts: [number, number] };

/**
 * The order of gluing. Always the seam that needs the fewest new folds, and among
 * those the one next to the last, so the model closes like a zip. Parts are
 * finished one by one and then joined, starting from the first: one edge adds a part, which
 * hangs on it like on a fold from then on, and is glued all the way round before the next one comes.
 */
function orderOf(solid: Solid, placed: readonly Placed[], at: readonly number[], cut: readonly number[]): { edge: number; folds: number[]; joins: Step["joins"] }[] {
  const partOf = (face: number) => placed[at[face]].part;
  const left = new Set<Loose>(
    cut.map((edge) => {
      const { sides, length, a, b } = solid.edges[edge];
      const faces: [number, number] = [sides[0].face, sides[1].face];
      return { edge, faces, path: undefined, length, corners: [a, b], parts: [partOf(faces[0]), partOf(faces[1])] };
    }),
  );
  // What hangs together so far: every face with its neighbours, and the fold between them unless they are glued.
  const beside: { face: number; fold?: number }[][] = placed.map(() => []);
  placed.forEach(({ face, parent }, fold) => {
    if (parent < 0) return;
    beside[face].push({ face: parent, fold });
    beside[parent].push({ face, fold });
  });
  /** The folds on the way from one face to another. */
  const between = (from: number, to: number): number[] => {
    const came = new Map<number, { face: number; fold?: number }>([[from, { face: from }]]);
    for (const face of came.keys()) {
      if (face === to) break;
      for (const next of beside[face]) if (!came.has(next.face)) came.set(next.face, { face, fold: next.fold });
    }
    const path: number[] = [];
    for (let face = to; face !== from; ) {
      const step = came.get(face);
      if (!step) break;
      if (step.fold !== undefined) path.push(step.fold);
      face = step.face;
    }
    return path;
  };

  const folded = new Set<number>();
  const glued = new Map<number, number>();
  const order: { edge: number; folds: number[]; joins: Step["joins"] }[] = [];
  let last: Loose | undefined;
  /** Glues the best of the seams that are ready, if there is one. */
  const take = (joins: Step["joins"], ready: (seam: Loose) => boolean): Loose | undefined => {
    let best: Loose | undefined;
    let least = Infinity;
    for (const seam of left) {
      if (!ready(seam)) continue;
      if (joins === "faces") seam.path ??= between(...seam.faces);
      const need = (seam.path ?? []).filter((fold) => !folded.has(fold)).length;
      const near = last?.corners.some((corner) => seam.corners.includes(corner)) ? 0 : 1;
      // Edges at a corner that is partly glued already are nearly in place.
      const held = seam.corners.reduce((sum, corner) => sum + Math.min(2, glued.get(corner) ?? 0), 0);
      const cost = need * 100 + near * 10 - held * 3 - seam.length * 0.5;
      if (cost < least) [best, least] = [seam, cost];
    }
    if (!best) return undefined;
    const folds = (best.path ?? []).filter((fold) => !folded.has(fold)).sort((a, b) => a - b);
    for (const fold of folds) folded.add(fold);
    for (const corner of best.corners) glued.set(corner, (glued.get(corner) ?? 0) + 1);
    order.push({ edge: best.edge, folds, joins });
    left.delete(best);
    last = best;
    return best;
  };

  const count = placed.length ? placed[placed.length - 1].part + 1 : 0;
  for (let part = 0; part < count; part += 1) {
    last = undefined;
    const inside = ({ parts }: Loose) => parts[0] === part && parts[1] === part;
    let seam = take("faces", inside);
    while (seam) seam = take("faces", inside);
  }
  const inHand = new Set<number>([0]);
  while (left.size) {
    if (take("faces", ({ parts }) => parts.every((part) => inHand.has(part)))) continue;
    const added = take("parts", ({ parts }) => parts.some((part) => inHand.has(part)));
    if (added) {
      const [a, b] = added.faces;
      beside[a].push({ face: b });
      beside[b].push({ face: a });
      for (const part of added.parts) inHand.add(part);
    } else {
      // Separate bodies in one file never touch, so start again from any part that is left.
      const [{ parts }] = left;
      inHand.add(parts[0]);
    }
  }
  // Where a model stays open, some folds are needed for no edge. They go with the last one of their part.
  placed.forEach(({ parent, part }, fold) => {
    if (parent < 0 || folded.has(fold) || !order.length) return;
    const own = order.findLast(({ edge }) => solid.edges[edge].sides.some(({ face }) => partOf(face) === part));
    (own ?? order[order.length - 1]).folds.push(fold);
  });
  return order;
}

/** The angle inside a face at one of its corners, in radians. The face lies to the left of its edges, where y points down. */
function cornerOf(poly: readonly Point[], i: number): number {
  const [a, b, c] = [poly[(i + poly.length - 1) % poly.length], poly[i], poly[(i + 1) % poly.length]];
  const angle = atan2(c[1] - b[1], c[0] - b[0]) - atan2(a[1] - b[1], a[0] - b[0]);
  return (angle + 4 * Math.PI) % (2 * Math.PI);
}

/** The turn that puts the top of the model at the top of the paper, for as many faces as agree on one. */
function upright(solid: Solid, placed: readonly Placed[]): number {
  const ups = placed.map(({ face, poly }) => {
    const [a, b] = solid.faces[face].map((id) => solid.points[id]);
    const along = unit(sub(b, a));
    const inwards = cross(solid.normals[face], along);
    const length = far(poly[1][0] - poly[0][0], poly[1][1] - poly[0][1]);
    const [dx, dy] = [(poly[1][0] - poly[0][0]) / length, (poly[1][1] - poly[0][1]) / length];
    // Straight up in space, laid on the paper of this face. Level faces have next to none.
    const [x, y] = [along[1] * dx + inwards[1] * dy, along[1] * dy - inwards[1] * dx];
    const tall = far(x, y);
    return { x: x / (tall || 1), y: y / (tall || 1), weight: tall < 0.1 ? 0 : areaOf(solid.flats[face]) * tall };
  });
  let [best, most] = [Number.NaN, 0];
  for (const one of ups) {
    if (!one.weight) continue;
    let [x, y, all] = [0, 0, 0];
    for (const other of ups) {
      const near = one.x * other.x + one.y * other.y;
      if (near < 0.8) continue;
      // The more two faces agree, the more they count for each other: to the power of 40.
      const eighth = near * near * near * near * near * near * near * near;
      const pull = other.weight * eighth * eighth * eighth * eighth * eighth;
      x += other.x * pull;
      y += other.y * pull;
      all += pull;
    }
    if (all > most * 1.001) [best, most] = [atan2(y, x), all];
  }
  return Number.isNaN(best) ? 0 : -90 - (best * 180) / Math.PI;
}

export type Making = { height: number; tab: number; plan: Plan; room?: Room };

export function unfold(solid: Solid, { height, tab, plan, room }: Making): Net {
  let grown = grow(solid, plan.root, plan.way, height, room);
  const angle = upright(solid, grown);
  if (angle) {
    const move = turn(angle);
    grown = grown.map((one) => {
      const poly = one.poly.map((point) => through(move, point));
      return { ...one, poly, pieces: solid.pieces[one.face].map((piece) => piece.map((i) => poly[i])) };
    });
  }
  const placed = grown;
  const at: number[] = [];
  placed.forEach(({ face }, index) => {
    at[face] = index;
  });
  const sideOf = (face: number, side: number): Side => {
    const { poly } = placed[at[face]];
    return { face, side, a: poly[side], b: poly[(side + 1) % poly.length] };
  };

  const joined = new Set<number>();
  const folds: Fold[] = [];
  const hinge: (number | null)[] = placed.map((one) => {
    if (one.parent < 0) return null;
    const edge = solid.sides[one.face][one.side];
    joined.add(edge);
    folds.push({ edge, parent: sideOf(one.parent, one.parentSide), child: sideOf(one.face, one.side), angle: solid.edges[edge].angle });
    return folds.length - 1;
  });
  const faces: PaperFace[] = solid.faces.map((_, id) => {
    const { part, poly, pieces } = placed[at[id]];
    return { id, part, poly, pieces, fold: hinge[at[id]] };
  });
  const parts: Part[] = [];
  for (const one of placed) {
    if (one.parent < 0) parts.push({ faces: [], root: one.face });
    parts[one.part].faces.push(one.face);
  }

  const cut = solid.edges.flatMap((edge, index) => (edge.sides.length === 2 && !joined.has(index) ? [index] : []));
  const order = orderOf(solid, placed, at, cut);
  const seams: Seam[] = order.map(({ edge }, index) => {
    const { sides, angle, length } = solid.edges[edge];
    return { number: index + 1, edge, ends: [sideOf(sides[0].face, sides[0].side), sideOf(sides[1].face, sides[1].side)], tab: null, angle, length: length * height };
  });
  const steps: Step[] = order.map((step, index) => ({ seam: index, folds: step.folds.map((one) => hinge[one] as number), joins: step.joins }));
  const rims = solid.edges.flatMap((edge) => (edge.sides.length === 1 ? [sideOf(edge.sides[0].face, edge.sides[0].side)] : []));

  const tabs: Tab[] = [];
  if (tab > 0) {
    const taken = parts.map((part) => part.faces.map((id) => ({ poly: faces[id].poly, pieces: faces[id].pieces, box: boxOf(faces[id].poly) })));
    seams.forEach((seam, index) => {
      let best: { end: Side; poly: Point[]; area: number } | undefined;
      // The tab sits on the face that is in place first: the later one is then pressed onto it from outside.
      for (const { end, partner } of seam.ends.map((end, i) => ({ end, partner: seam.ends[1 - i] })).sort((x, y) => at[x.end.face] - at[y.end.face])) {
        const others = taken[faces[end.face].part];
        for (const share of [1, 0.8, 0.6, 0.42, 0.28]) {
          const poly = tabFor(end, faces[partner.face].poly, partner.side, tab * share, others);
          // Folded over, it lies on the back of its partner.
          if (!poly || !hides(faces[partner.face].poly, partner.side, carried(poly, end, partner))) continue;
          const shape = { poly, pieces: [poly], box: boxOf(poly) };
          if (others.some((other) => collide(shape, other, 0.05))) continue;
          const area = areaOf(poly);
          // The other face gets it only if there is clearly more room for glue.
          if (!best || area > best.area * 1.25) best = { end, poly, area };
          break;
        }
      }
      if (!best) return;
      const { end, poly } = best;
      taken[faces[end.face].part].push({ poly, pieces: [poly], box: boxOf(poly) });
      seam.tab = { seam: index, face: end.face, side: end.side, poly };
      tabs.push(seam.tab);
    });
  }
  return { faces, folds, seams, rims, tabs, parts, steps, height };
}

/** The free angle beside an edge at one of its ends, up to the next paper around that corner. */
function gapAt(corner: Point, along: Point, sense: 1 | -1, others: readonly { poly: readonly Point[] }[]): number {
  const start = atan2(along[1] - corner[1], along[0] - corner[0]);
  let gap = Math.PI;
  for (const { poly } of others) {
    for (let i = 0; i < poly.length; i += 1) {
      if (Math.abs(poly[i][0] - corner[0]) > 0.02 || Math.abs(poly[i][1] - corner[1]) > 0.02) continue;
      for (const next of [poly[(i + 1) % poly.length], poly[(i + poly.length - 1) % poly.length]]) {
        const angle = ((atan2(next[1] - corner[1], next[0] - corner[0]) - start) * sense + 4 * Math.PI) % (2 * Math.PI);
        if (angle > 0.002 && angle < gap) gap = angle;
      }
    }
  }
  return gap;
}

/** A little less than the angle there is, so that scissors get between. */
const spared = (angle: number): number => angle - Math.min(0.06, angle * 0.25);

/** A tab on this side: slim enough to stay hidden under the face it is glued to, and to fit the gap it stands in. */
function tabFor({ a, b }: Side, partner: readonly Point[], side: number, width: number, others: readonly { poly: readonly Point[] }[]): Point[] | undefined {
  const length = far(b[0] - a[0], b[1] - a[1]);
  const steepest = Math.PI / 3;
  // The partner runs the other way, so its end lies at our start.
  const atStart = Math.min(steepest, spared(cornerOf(partner, (side + 1) % partner.length)), spared(gapAt(a, b, 1, others)));
  const atEnd = Math.min(steepest, spared(cornerOf(partner, side)), spared(gapAt(b, a, -1, others)));
  const lean = 1 / tan(atStart) + 1 / tan(atEnd);
  // On a short edge a tab has to be deep for its length, or fingers find nothing to hold.
  const deep = Math.min(width, Math.max(length * 0.4, Math.min(3, length * 0.6)), (length * 0.72) / lean);
  // In a narrow slit it becomes a wedge. Less than this much of it would only tear.
  if (deep < (Math.min(atStart, atEnd) < 0.2 ? 1.8 : 0.9)) return undefined;
  const [ex, ey] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  // Out of the face: to the right of its direction, as y points down.
  const [ox, oy] = [-ey, ex];
  const [s, e] = [deep / tan(atStart), deep / tan(atEnd)];
  return [a, [a[0] + ex * s + ox * deep, a[1] + ey * s + oy * deep], [b[0] - ex * e + ox * deep, b[1] - ey * e + oy * deep], b];
}

/** Points beside one end of a seam, moved on the paper until this end meets the other one, which runs the other way. */
export function carried(points: readonly Point[], { a, b }: Side, { a: start, b: end }: Side): Point[] {
  const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], start[0] - end[0], start[1] - end[1]];
  const square = ux * ux + uy * uy;
  const [c, s] = [(ux * vx + uy * vy) / square, (ux * vy - uy * vx) / square];
  return points.map(([x, y]) => [end[0] + (x - a[0]) * c - (y - a[1]) * s, end[1] + (x - a[0]) * s + (y - a[1]) * c]);
}
/** Whether a face covers a tab that is glued to one of its sides from behind. */
const hides = (face: readonly Point[], side: number, tab: readonly Point[]): boolean => tab.slice(1, 3).every((corner) => contains(face, corner)) && !face.some((corner, i) => i !== side && i !== (side + 1) % face.length && contains(tab, corner));

/** How much paper the model is made of, in square millimetres. */
export const paperIn = (net: Net): number => net.faces.reduce((sum, face) => sum + areaOf(face.poly), 0) + net.tabs.reduce((sum, tab) => sum + areaOf(tab.poly), 0);
