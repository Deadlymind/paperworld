// From any list of points and faces to a clean skin: every point once, no walls inside,
// two faces at every edge, and all of them facing outwards.
import { atan2 } from "./exact";
import { add, cross, dot, layTriangles, mul, normalOf, size, sub, unit, type Vec } from "./vec";

export type Mesh = { points: Vec[]; faces: number[][] };

/** Something about a model that the visitor can change. The message is a key of the dictionary. */
export class ModelError extends Error {
  readonly values?: Record<string, string | number>;
  constructor(message: string, values?: Record<string, string | number>) {
    super(message);
    this.values = values;
  }
}

/** One name for the way from a to b. */
export const key = (a: number, b: number): number => a * 4_194_304 + b;
/** One name for an edge, whichever way it is walked. */
export const edgeKey = (a: number, b: number): number => (a < b ? key(a, b) : key(b, a));

/** Gives points at the same place one number, and forgets the points that no face uses. */
export function weld({ points, faces }: Mesh): Mesh {
  let reach = 0;
  for (const point of points) for (const value of point) reach = Math.max(reach, Math.abs(value));
  const step = reach * 2e-6 || 1;
  const cells = new Map<string, number>();
  const kept: Vec[] = [];
  const numbers = new Map<number, number>();
  const numberOf = (index: number): number => {
    const known = numbers.get(index);
    if (known !== undefined) return known;
    const point = points[index];
    const [x, y, z] = point.map((value) => Math.round(value / step));
    let found: number | undefined;
    for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) for (const dz of [0, -1, 1]) found ??= cells.get(`${x + dx},${y + dy},${z + dz}`);
    if (found === undefined) {
      found = kept.length;
      kept.push(point);
      cells.set(`${x},${y},${z}`, found);
    }
    numbers.set(index, found);
    return found;
  };
  const clean: number[][] = [];
  for (const face of faces) {
    const ids = face.map(numberOf);
    const loop = ids.filter((id, i) => id !== ids[(i + 1) % ids.length]);
    if (new Set(loop).size !== loop.length || loop.length < 3) continue;
    if (size(normalOf(loop.map((id) => kept[id]))) < step * step) continue;
    clean.push(loop);
  }
  return { points: kept, faces: clean };
}

type Side = { face: number; side: number };
type Owners = Map<number, Side[]>;
/** Which faces run along each edge, whatever their direction. */
export function ownersOf(faces: readonly (readonly number[])[]): Owners {
  const owners: Owners = new Map();
  faces.forEach((loop, face) => {
    loop.forEach((a, side) => {
      const name = edgeKey(a, loop[(side + 1) % loop.length]);
      const list = owners.get(name);
      if (list) list.push({ face, side });
      else owners.set(name, [{ face, side }]);
    });
  });
  return owners;
}

/** Leaves out faces that lie on each other: a wall between two bodies, or one face written twice. */
function withoutTwins({ points, faces }: Mesh): Mesh {
  const places = new Map<string, { face: number[]; ways: number }>();
  for (const face of faces) {
    const from = face.indexOf(Math.min(...face));
    const [after, before] = [face[(from + 1) % face.length], face[(from + face.length - 1) % face.length]];
    const name = [...face].sort((a, b) => a - b).join(" ");
    const known = places.get(name) ?? { face, ways: 0 };
    known.ways += after < before ? 1 : -1;
    places.set(name, known);
  }
  const single = [...places.values()].filter(({ ways }) => ways !== 0);
  // Some programs write every face once for each side.
  return { points, faces: (single.length ? single : [...places.values()]).map(({ face }) => face) };
}

/** How often the triangles wind around a point: once inside a body, not at all outside. */
function windingAt({ points, faces }: Mesh, at: Vec): number {
  let sum = 0;
  for (const [i, j, k] of faces) {
    const [a, b, c] = [sub(points[i], at), sub(points[j], at), sub(points[k], at)];
    const [p, q, r] = [size(a), size(b), size(c)];
    sum += Math.atan2(dot(a, cross(b, c)), p * q * r + dot(a, b) * r + dot(b, c) * p + dot(c, a) * q);
  }
  return sum / (2 * Math.PI);
}

/** Looking through more walls than this would take too long. */
const mostLooks = 40_000_000;
/** Leaves out walls inside a body: pieces of skin with a body on both sides. Works on triangles. */
function withoutWalls(mesh: Mesh): Mesh {
  const { points, faces } = mesh;
  const owners = ownersOf(faces);
  const normals = faces.map((face) => normalOf(face.map((id) => points[id])));
  const taken = new Uint8Array(faces.length);
  const pieces: number[][] = [];
  for (let start = 0; start < faces.length; start += 1) {
    if (taken[start]) continue;
    taken[start] = 1;
    const piece = [start];
    let ends = false;
    for (const face of piece) {
      const loop = faces[face];
      loop.forEach((a, side) => {
        const list = owners.get(edgeKey(a, loop[(side + 1) % loop.length])) ?? [];
        if (list.length > 2) ends = true;
        else {
          for (const { face: other } of list) {
            if (taken[other]) continue;
            taken[other] = 1;
            piece.push(other);
          }
        }
      });
    }
    if (ends) pieces.push(piece);
  }
  if (pieces.length * faces.length > mostLooks) return mesh;
  const gone = new Set<number>();
  for (const piece of pieces) {
    const widest = piece.reduce((best, face) => (size(normals[face]) > size(normals[best]) ? face : best));
    const middle = mul(faces[widest].map((id) => points[id]).reduce(add), 1 / 3);
    const step = mul(unit(normals[widest]), Math.sqrt(size(normals[widest])) * 1e-3);
    // Skin has a body on one side only.
    if (Math.abs(windingAt(mesh, add(middle, step)) + windingAt(mesh, sub(middle, step))) > 1.5) for (const face of piece) gone.add(face);
  }
  return { points, faces: faces.filter((_, face) => !gone.has(face)) };
}

/** Pairs the faces that meet at one edge, so that each pair has the inside of a body between them. Undefined when the file does not say what is inside. */
function pairsOf({ points, faces }: Mesh, list: readonly Side[]): [Side, Side][] | undefined {
  const [first] = list;
  const a = faces[first.face][first.side];
  const b = faces[first.face][(first.side + 1) % faces[first.face].length];
  const axis = unit(sub(points[b], points[a]));
  const into = ({ face, side }: Side): Vec => cross(unit(normalOf(faces[face].map((id) => points[id]))), mul(axis, faces[face][side] === a ? 1 : -1));
  const right = into(first);
  const up = cross(axis, right);
  const around = list
    .map((one) => ({ one, onwards: faces[one.face][one.side] === a, angle: atan2(dot(into(one), up), dot(into(one), right)) }))
    .sort((p, q) => p.angle - q.angle);
  const pairs: [Side, Side][] = [];
  around.forEach(({ one, onwards }, i) => {
    const partner = around[(i + around.length - 1) % around.length];
    if (onwards && !partner.onwards) pairs.push([one, partner.one]);
  });
  return pairs.length * 2 === list.length ? pairs : undefined;
}

/** Gives bodies that only touch along an edge corners and edges of their own. */
function apart(mesh: Mesh): Mesh {
  const { points, faces } = mesh;
  let total = 0;
  const first = faces.map((face) => {
    total += face.length;
    return total - face.length;
  });
  const leader = Int32Array.from({ length: total }, (_, i) => i);
  const find = (corner: number): number => {
    let at = corner;
    while (leader[at] !== at) {
      leader[at] = leader[leader[at]];
      at = leader[at];
    }
    return at;
  };
  const crowds: [Side, Side][][] = [];
  for (const list of ownersOf(faces).values()) {
    const pairs = list.length > 2 ? pairsOf(mesh, list) : undefined;
    if (pairs) crowds.push(pairs);
    for (const [one, other] of pairs ?? list.slice(1).map((next) => [list[0], next])) {
      for (const step of [0, 1]) {
        const mine = (one.side + step) % faces[one.face].length;
        const theirs = faces[other.face].indexOf(faces[one.face][mine]);
        leader[find(first[one.face] + mine)] = find(first[other.face] + theirs);
      }
    }
  }
  const numbers = new Map<number, number>();
  const kept: Vec[] = [];
  const parted = faces.map((face, index) =>
    face.map((id, i) => {
      const corner = find(first[index] + i);
      const known = numbers.get(corner);
      if (known !== undefined) return known;
      numbers.set(corner, kept.length);
      kept.push(points[id]);
      return kept.length - 1;
    }),
  );
  // A body that touches itself has the same corners on both sides of the edge. One more in the middle tells them apart.
  const between = new Map<number, number>();
  for (const pairs of crowds) {
    const known = new Set<number>();
    for (const pair of pairs) {
      const [a, b] = [0, 1].map((step) => parted[pair[0].face][(pair[0].side + step) % parted[pair[0].face].length]);
      if (known.has(edgeKey(a, b))) {
        for (const { face, side } of pair) between.set(first[face] + side, kept.length);
        kept.push(mul(add(kept[a], kept[b]), 0.5));
      }
      known.add(edgeKey(a, b));
    }
  }
  return { points: kept, faces: parted.map((face, index) => face.flatMap((id, i) => [id, between.get(first[index] + i) ?? []].flat())) };
}

/** Turns faces over until neighbours agree and the outside is outside. */
function orient({ points, faces }: Mesh, owners: Owners): Mesh {
  for (const list of owners.values()) if (list.length > 2) throw new ModelError("More than two faces meet at one edge. Repair the model in your 3D program first.");
  const result = faces.map((face) => [...face]);
  const seen = new Uint8Array(faces.length);
  for (let start = 0; start < faces.length; start += 1) {
    if (seen[start]) continue;
    seen[start] = 1;
    const body = [start];
    let closed = true;
    for (const face of body) {
      const loop = result[face];
      for (let side = 0; side < loop.length; side += 1) {
        const [a, b] = [loop[side], loop[(side + 1) % loop.length]];
        const list = owners.get(edgeKey(a, b)) ?? [];
        if (list.length < 2) {
          closed = false;
          continue;
        }
        const other = list[0].face === face ? list[1].face : list[0].face;
        const theirs = result[other];
        const at = theirs.indexOf(a);
        // Neighbours run along their edge in opposite directions.
        const agrees = theirs[(at + theirs.length - 1) % theirs.length] === b;
        if (!seen[other]) {
          if (!agrees) theirs.reverse();
          seen[other] = 1;
          body.push(other);
        } else if (!agrees) throw new ModelError("The inside and the outside of this model run into each other. Repair it in your 3D program first.");
      }
    }
    if (!closed) continue;
    let volume = 0;
    for (const face of body) {
      const loop = result[face];
      for (let i = 1; i + 1 < loop.length; i += 1) volume += dot(points[loop[0]], cross(points[loop[i]], points[loop[i + 1]]));
    }
    if (volume < 0) for (const face of body) result[face].reverse();
  }
  return { points, faces: result };
}

/** The skin of a body as paper needs it. Throws a ModelError when there is none. */
export function skinOf(raw: Mesh): Mesh {
  const mesh = weld(raw);
  const owners = ownersOf(mesh.faces);
  for (const list of owners.values()) {
    if (list.length < 3) continue;
    const clear = apart(withoutWalls(layTriangles(withoutTwins(mesh))));
    return orient(clear, ownersOf(clear.faces));
  }
  return orient(mesh, owners);
}
