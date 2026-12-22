// From any list of points and faces to a solid that paper can follow: flat neighbours
// joined into one face, and every edge known by its fold angle.
import { atan2, cos } from "./exact";
import { edgeKey, key, type Mesh, ModelError, ownersOf, skinOf } from "./skin";
import { cross, dot, isConvex, middle, mul, normalOf, type Point, size, sub, triangles, unit, type Vec } from "./vec";

/** The one problem the app can solve by itself: with fewer faces the model can be folded. */
export class TooDetailed extends ModelError {}

export type Edge = {
  a: number;
  b: number;
  /** The one or two faces that meet here, and which of their sides it is. */
  sides: { face: number; side: number }[];
  /** How far the paper folds, in radians. Positive folds away from you, negative towards you. */
  angle: number;
  length: number;
};
export type Solid = {
  /** Centred, standing on nothing yet, exactly 1 high. */
  points: Vec[];
  /** Corners of each face, anticlockwise when seen from outside. */
  faces: number[][];
  normals: Vec[];
  /** Each face laid flat in its own plane, printed side up. */
  flats: Point[][];
  /** Each face as convex pieces: the face itself, or triangles when it has a notch. */
  pieces: number[][][];
  edges: Edge[];
  /** The edge at each side of each face. */
  sides: number[][];
  /** Width, height and depth, for a height of 1. */
  spread: Vec;
};

const flatEnough = cos((0.6 * Math.PI) / 180);

/** A face laid flat, with its first side along x. The printed side faces the reader. */
export function layFlat(corners: readonly Vec[]): Point[] {
  const normal = unit(normalOf(corners));
  const along = unit(sub(corners[1], corners[0]));
  const inwards = cross(normal, along);
  return corners.map((corner) => {
    const from = sub(corner, corners[0]);
    return [dot(from, along), -dot(from, inwards)];
  });
}

/** How far the corners of a face stray from one plane, compared with its size. */
function bend(corners: readonly Vec[]): number {
  if (corners.length === 3) return 0;
  const normal = unit(normalOf(corners));
  const centre = middle(corners);
  let out = 0;
  let reach = 0;
  for (const corner of corners) {
    const from = sub(corner, centre);
    out = Math.max(out, Math.abs(dot(from, normal)));
    reach = Math.max(reach, size(from));
  }
  return out / (reach || 1);
}

/** Joins neighbours that lie in one plane, so a cube of twelve triangles has six faces again. */
function joinFlat({ points, faces }: Mesh): Mesh {
  const loops: (number[] | null)[] = faces.map((face) => face);
  const normals = faces.map((face) => unit(normalOf(face.map((id) => points[id]))));
  const owner = new Map<number, number>();
  const claim = (face: number) => {
    const loop = loops[face];
    loop?.forEach((a, i) => {
      owner.set(key(a, loop[(i + 1) % loop.length]), face);
    });
  };
  loops.forEach((_, face) => {
    claim(face);
  });
  const waiting = loops.map((_, face) => face);
  for (let face = waiting.pop(); face !== undefined; face = waiting.pop()) {
    const mine = loops[face];
    if (!mine) continue;
    for (let side = 0; side < mine.length; side += 1) {
      const other: number | undefined = owner.get(key(mine[(side + 1) % mine.length], mine[side]));
      if (other === undefined || other === face || dot(normals[face], normals[other]) < flatEnough) continue;
      const theirs = loops[other] as number[];
      const shared: boolean[] = mine.map((a, i) => owner.get(key(mine[(i + 1) % mine.length], a)) === other);
      const runs = shared.filter((yes, i) => yes && !shared[(i + mine.length - 1) % mine.length]).length;
      const length = shared.filter(Boolean).length;
      // Bodies that were taken apart have corners of their own at the same place.
      const places = new Set(theirs.map((id) => points[id]));
      const touching = mine.filter((id) => places.has(points[id])).length;
      // One unbroken seam and no other contact: otherwise the joined face would have a hole.
      if (runs !== 1 || touching !== length + 1) continue;
      const from: number = shared.findIndex((yes, i) => yes && !shared[(i + mine.length - 1) % mine.length]);
      const first: number = mine[from];
      const last: number = mine[(from + length) % mine.length];
      const joined: number[] = [];
      for (let i = (from + length) % mine.length; mine[i] !== first; i = (i + 1) % mine.length) joined.push(mine[i]);
      for (let i = theirs.indexOf(first); theirs[i] !== last; i = (i + 1) % theirs.length) joined.push(theirs[i]);
      const corners = joined.map((id) => points[id]);
      if (joined.length < 3 || bend(corners) > 0.001) continue;
      mine.forEach((a, i) => {
        owner.delete(key(a, mine[(i + 1) % mine.length]));
      });
      theirs.forEach((a, i) => {
        owner.delete(key(a, theirs[(i + 1) % theirs.length]));
      });
      loops[other] = null;
      loops[face] = joined;
      normals[face] = unit(normalOf(corners));
      claim(face);
      waiting.push(face);
      break;
    }
  }
  return { points, faces: loops.filter((loop) => loop !== null) };
}

/** Drops corners in the middle of a straight edge between two faces. */
function dropStraight({ points, faces }: Mesh): Mesh {
  const loops = faces.map((face) => [...face]);
  const edges = new Set(ownersOf(faces).keys());
  const homes = new Map<number, number[][]>();
  for (const loop of loops) for (const id of loop) homes.set(id, [...(homes.get(id) ?? []), loop]);
  for (const [id, home] of homes) {
    if (home.length > 2 || home.some((loop) => loop.length < 4)) continue;
    const ends = home.map((loop) => {
      const at = loop.indexOf(id);
      return [loop[(at + loop.length - 1) % loop.length], loop[(at + 1) % loop.length]];
    });
    const [[before, after]] = ends;
    const direct = edgeKey(before, after);
    // Two edges between the same corners could not be told apart.
    if (edges.has(direct) || ends.some(([a, b]) => edgeKey(a, b) !== direct)) continue;
    if (dot(unit(sub(points[id], points[before])), unit(sub(points[after], points[id]))) <= 0.99995) continue;
    for (const loop of home) loop.splice(loop.indexOf(id), 1);
    edges.add(direct);
  }
  return { points, faces: loops };
}

/** A closed skin with nothing inside, like a sheet folded onto itself. */
function isThin(points: readonly Vec[], faces: readonly (readonly number[])[]): boolean {
  let [volume, area] = [0, 0];
  for (const face of faces) {
    const corners = face.map((id) => sub(points[id], points[0]));
    const normal = normalOf(corners);
    volume += dot(normal, corners[0]) / 6;
    area += size(normal) / 2;
  }
  const closed = [...ownersOf(faces).values()].every((list) => list.length === 2);
  return closed && Math.abs(volume) < 1e-4 * area * Math.sqrt(area);
}

export const maxFaces = 400;

/** Checks a mesh and prepares it for paper. Throws a ModelError that says what is wrong. */
export function solidOf(raw: Mesh, options: { join?: boolean } = {}): Solid {
  if (raw.points.some((point) => !point.every(Number.isFinite))) throw new ModelError("A corner of this model has no valid position.");
  let mesh = skinOf(raw);
  if (mesh.faces.length < 3) throw new ModelError("This model has too few faces to fold.");
  // Corners that do not lie in one plane cannot be cut from flat paper: split those faces.
  mesh = {
    points: mesh.points,
    faces: mesh.faces.flatMap((face) => {
      const corners = face.map((id) => mesh.points[id]);
      return bend(corners) > 0.004 ? triangles(layFlat(corners)).map((three) => three.map((i) => face[i])) : [face];
    }),
  };
  if (options.join !== false) mesh = dropStraight(joinFlat(mesh));
  if (mesh.faces.length > maxFaces) throw new TooDetailed("This model has {count} faces. Paper works up to {most}.", { count: mesh.faces.length, most: maxFaces });

  const used = [...new Set(mesh.faces.flat())];
  const place = new Map(used.map((id, index) => [id, index]));
  const faces = mesh.faces.map((face) => face.map((id) => place.get(id) as number));
  const raws = used.map((id) => mesh.points[id]);
  const low = [0, 1, 2].map((axis) => Math.min(...raws.map((point) => point[axis])));
  const high = [0, 1, 2].map((axis) => Math.max(...raws.map((point) => point[axis])));
  const tall = high[1] - low[1];
  const widest = Math.max(high[0] - low[0], high[2] - low[2]);
  if (!(tall > 1e-9) || tall < widest / 60 || isThin(raws, faces)) throw new ModelError("This model is flat. Paper folds around a body with height, width and depth.");
  const centre: Vec = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2];
  const points = raws.map((point) => mul(sub(point, centre), 1 / tall));

  const normals = faces.map((face) => unit(normalOf(face.map((id) => points[id]))));
  const flats = faces.map((face) => layFlat(face.map((id) => points[id])));
  const pieces = flats.map((flat) => (isConvex(flat) ? [flat.map((_, i) => i)] : triangles(flat)));
  const edges: Edge[] = [];
  const sides: number[][] = faces.map((face) => face.map(() => -1));
  for (const list of ownersOf(faces).values()) {
    const [{ face, side }, other] = list;
    const [a, b] = [faces[face][side], faces[face][(side + 1) % faces[face].length]];
    for (const one of list) sides[one.face][one.side] = edges.length;
    let angle = 0;
    if (other) {
      const inwards = cross(normals[other.face], unit(sub(points[a], points[b])));
      angle = atan2(-dot(normals[face], inwards), dot(normals[face], normals[other.face]));
    }
    edges.push({ a, b, sides: list, angle, length: size(sub(points[a], points[b])) });
  }
  return { points, faces, normals, flats, pieces, edges, sides, spread: [(high[0] - low[0]) / tall, 1, (high[2] - low[2]) / tall] };
}

/** Folds of less than half a degree are not worth a line. */
export const isFlat = (edge: Edge): boolean => edge.sides.length === 2 && Math.abs(edge.angle) < 0.009;
