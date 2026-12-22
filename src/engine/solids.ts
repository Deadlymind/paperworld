// The shapes that come with the app, and the ones that grow from a number.
import { cos, sin } from "./exact";
import { hull } from "./hull";
import { type Solid, solidOf } from "./mesh";
import { found, readPlans } from "./plans";
import type { Mesh } from "./skin";
import { keepPlans } from "./unfold";
import { clamp, lerp, middle, size, sub, type Vec } from "./vec";

type Recipe = {
  id: string;
  /** English name, a key of the dictionary. */
  name: string;
  group: "solids" | "things";
  /** How many sides it has around, and the fewest and most it can have. */
  sides?: [usual: number, fewest: number, most: number];
  make: (sides: number) => Mesh;
  /** From where it looks best, in degrees around the upright axis. Only for shapes that have a front. */
  yaw?: number;
  /** The pattern it wears until the visitor chooses one. */
  dress?: "world" | "dots" | "stripes" | "stars" | "checks";
  /** Which of the four papers a face takes. Without it, neighbours simply differ. */
  paper?: (centre: Vec, normal: Vec) => number;
};

/** Spins an outline of [radius, height] pairs around the upright axis. Rings may be turned by a part of a step. */
export function turned(outline: readonly [radius: number, height: number, turn?: number][], count: number): Mesh {
  const points: Vec[] = [];
  const faces: number[][] = [];
  const rings = outline.map(([radius, height, turn = 0]) => {
    if (radius < 1e-6) {
      points.push([0, height, 0]);
      return [points.length - 1];
    }
    return Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * (i + 0.5 + turn)) / count;
      points.push([sin(angle) * radius, height, cos(angle) * radius]);
      return points.length - 1;
    });
  });
  if (rings[0].length > 1) faces.push(rings[0]);
  for (let ring = 0; ring + 1 < rings.length; ring += 1) {
    const [low, high] = [rings[ring], rings[ring + 1]];
    const twist = (outline[ring + 1][2] ?? 0) - (outline[ring][2] ?? 0);
    for (let i = 0; i < count; i += 1) {
      const j = (i + 1) % count;
      if (low.length === 1) faces.push([low[0], high[i], high[j]]);
      else if (high.length === 1) faces.push([low[i], low[j], high[0]]);
      else if (Math.abs(twist) < 1e-6) faces.push([low[i], low[j], high[j], high[i]]);
      else {
        // Half a step of turn makes a band of triangles that stand on their base and on their tip.
        const k = twist > 0 ? i : j;
        faces.push([low[i], low[j], high[k]], [low[j], high[(k + 1) % count], high[k]]);
      }
    }
  }
  const top = rings[rings.length - 1];
  if (top.length > 1) faces.push(top);
  return { points, faces };
}

/** A flat outline that swells to a point in front and behind: stars, hearts. */
function pillow(rim: readonly [number, number][], depth: number, tip: [number, number] = [0, 0]): Mesh {
  const points: Vec[] = [...rim.map(([x, y]): Vec => [x, y, 0]), [tip[0], tip[1], depth], [tip[0], tip[1], -depth]];
  const [front, back] = [rim.length, rim.length + 1];
  return { points, faces: rim.flatMap((_, i) => [[i, (i + 1) % rim.length, front], [(i + 1) % rim.length, i, back]]) };
}

const icosahedron = (turn = 0): Mesh => turned([[0, -Math.sqrt(1.25)], [1, -0.5, turn], [1, 0.5, turn + 0.5], [0, Math.sqrt(1.25)]], 5);

/** The solid whose corners are the middles of the faces of an icosahedron. */
function dodecahedron(): Mesh {
  const inner = icosahedron();
  return hull(inner.faces.map((face) => middle(face.map((id) => inner.points[id]))));
}

/** Every rib is the same six-cornered outline, larger or smaller, so all sides of the body stay flat. */
function whale(): Mesh {
  const rib = [[-0.41, -0.58], [0.41, -0.58], [0.66, -0.03], [0.36, 0.58], [-0.36, 0.58], [-0.66, -0.03]] as const;
  // From nose to tail: place along the body, height, size.
  const ribs = [[1.55, -0.04, 0.6], [0.7, 0.06, 1], [-0.45, 0.05, 0.9], [-1.55, 0.3, 0.26]] as const;
  const points: Vec[] = [];
  const rings = ribs.map(([z, y, scale]) =>
    rib.map(([x, up]) => {
      points.push([x * scale, y + up * scale, z]);
      return points.length - 1;
    }),
  );
  const faces: number[][] = [rings[0]];
  for (let at = 0; at + 1 < rings.length; at += 1) {
    for (let i = 0; i < 6; i += 1) {
      const j = (i + 1) % 6;
      faces.push([rings[at][i], rings[at][j], rings[at + 1][j], rings[at + 1][i]]);
    }
  }
  // The fluke: two fins and the notch between them.
  points.push([0.98, 0.74, -2.2], [-0.98, 0.74, -2.2], [0, 0.52, -2.02]);
  const [right, left, notch] = [points.length - 3, points.length - 2, points.length - 1];
  const [a, b, c, d, e, f] = rings[rings.length - 1];
  faces.push([c, d, right], [d, notch, right], [d, e, notch], [e, left, notch], [e, f, left]);
  faces.push([b, c, right], [b, right, notch], [a, b, notch], [a, notch, left], [f, a, left]);
  return { points, faces };
}

const upwards = (normal: Vec) => normal[1] > 0.2;
const root2 = Math.SQRT2;

export const shapes: readonly Recipe[] = [
  { id: "globe", name: "Globe", group: "things", dress: "world", yaw: -3, make: () => icosahedron(2.5) },
  { id: "crystal", name: "Crystal", group: "solids", dress: "stars", sides: [5, 3, 10], make: (n) => turned([[0, -1.63], [1, -0.85], [1, 0.85], [0, 1.63]], n) },
  { id: "diamond", name: "Diamond", group: "solids", sides: [8, 3, 10], make: (n) => turned([[0, -1], [1, 0], [0.63, 0.4]], n) },
  { id: "prism", name: "Prism", group: "solids", dress: "stripes", sides: [3, 3, 10], yaw: 46, make: (n) => turned([[1, -1.35], [1, 1.35]], n) },
  { id: "pyramid", name: "Pyramid", group: "solids", sides: [4, 3, 10], make: (n) => turned([[1, 0], [0, root2]], n) },
  { id: "lantern", name: "Lantern", group: "solids", sides: [6, 5, 10], make: (n) => turned([[0, -1.05], [1, 0, 0.5], [1, 0.4], [0, 1.25]], n) },
  { id: "octahedron", name: "Octahedron", group: "solids", dress: "dots", make: () => turned([[0, -1], [1, 0], [0, 1]], 4), paper: ([x, y, z]) => (y > 0 ? (x * z > 0 ? 0 : 1) : x * z > 0 ? 2 : 3) },
  { id: "tetrahedron", name: "Tetrahedron", group: "solids", yaw: 46, make: () => turned([[1, 0], [0, root2]], 3) },
  { id: "cube", name: "Cube", group: "solids", dress: "dots", make: () => turned([[1, -Math.SQRT1_2], [1, Math.SQRT1_2]], 4) },
  { id: "icosahedron", name: "Icosahedron", group: "solids", make: () => icosahedron() },
  { id: "spindle", name: "Spindle", group: "solids", dress: "stripes", sides: [6, 3, 10], make: (n) => turned([[0, -1.5], [1, 0], [0, 1.5]], n) },
  { id: "frustum", name: "Frustum", group: "solids", dress: "checks", sides: [5, 3, 10], make: (n) => turned([[1, -0.75], [0.55, 0.75]], n) },
  { id: "dodecahedron", name: "Dodecahedron", group: "solids", dress: "stars", make: dodecahedron },
  {
    id: "house",
    name: "House",
    group: "things",
    yaw: 24,
    make: () => {
      const front: [number, number][] = [[-0.62, 0], [0.62, 0], [0.62, 0.72], [0, 1.3], [-0.62, 0.72]];
      return hull([0.8, -0.8].flatMap((z) => front.map(([x, y]): Vec => [x, y, z])));
    },
    paper: (_, normal) => (normal[1] < -0.9 ? 2 : upwards(normal) ? 0 : Math.abs(normal[2]) > 0.9 ? 1 : 3),
  },
  {
    id: "star",
    name: "Star",
    group: "things",
    yaw: 32,
    sides: [5, 4, 8],
    make: (n) =>
      pillow(
        Array.from({ length: n * 2 }, (_, i) => {
          const angle = (Math.PI * i) / n;
          const reach = i % 2 ? (n === 4 ? 0.42 : 0.47) : 1;
          return [sin(angle) * reach, cos(angle) * reach];
        }),
        0.36,
      ),
    paper: (centre, normal) => (normal[2] > 0 ? 0 : 2) + (normal[0] * centre[1] - normal[1] * centre[0] > 0 ? 1 : 0),
  },
  {
    id: "heart",
    name: "Heart",
    group: "things",
    yaw: 32,
    make: () => {
      const half: [number, number][] = [[0, 0.44], [0.3, 0.78], [0.72, 0.76], [0.98, 0.42], [0.9, 0.02], [0.52, -0.5]];
      return pillow([...half, [0, -1], ...half.slice(1).reverse().map(([x, y]): [number, number] => [-x, y])], 0.42, [0, 0.06]);
    },
    paper: (centre, normal) => (normal[2] > 0 ? (centre[0] > 0 ? 0 : 3) : centre[0] > 0 ? 3 : 0),
  },
  {
    id: "pencil",
    name: "Pencil",
    group: "things",
    sides: [6, 4, 8],
    make: (n) => turned([[0.5, 0], [0.5, 0.36], [0.5, 1.7], [0.2, 2.24], [0, 2.74]], n),
    paper: (centre) => (centre[1] > 0.37 ? 3 : centre[1] > 0.2 ? 1 : centre[1] > -0.38 ? 0 : 2),
  },
  {
    id: "tree",
    name: "Fir tree",
    group: "things",
    sides: [6, 5, 8],
    make: (n) => turned([[0.17, 0], [0.17, 0.42], [0.8, 0.3], [0.34, 1.02], [0.6, 0.92], [0.24, 1.55], [0.42, 1.47], [0, 2.2]], n),
    // Tomato, sun and plum from the ground up, on a green trunk.
    paper: ([, height], normal) => (Math.abs(normal[1]) < 0.05 || normal[1] < -0.95 ? 2 : height < -0.12 ? 0 : height < 0.14 ? 1 : 3),
  },
  { id: "whale", name: "Whale", group: "things", make: whale, yaw: -58, paper: (centre, normal) => (normal[1] < -0.8 ? 1 : centre[2] < -1.12 ? 0 : 3) },
];

export const shapeOf = (id: string): Recipe | undefined => shapes.find((shape) => shape.id === id);

/** The same numbers in the same order for the same seed, on every device. */
export function dice(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** A low, broken rock with a flat base. `corners` says how many corners it starts from. */
export function rock(seed: number, corners: number): Mesh {
  const roll = dice(seed);
  const spots: Vec[] = [];
  while (spots.length < corners) {
    // Of a few random places take the one farthest from the others, so no face gets too small to cut.
    let best: Vec = [0, 1, 0];
    let room = -1;
    for (let tries = 0; tries < 14; tries += 1) {
      const y = roll() * 2 - 1;
      const angle = roll() * Math.PI * 2;
      const ring = Math.sqrt(1 - y * y);
      const spot: Vec = [cos(angle) * ring, y, sin(angle) * ring];
      const near = Math.min(2, ...spots.map((other) => size(sub(spot, other))));
      if (near > room) [best, room] = [spot, near];
    }
    spots.push(best);
  }
  const stretch: Vec = [lerp(0.95, 1.4, roll()), lerp(0.72, 1.1, roll()), lerp(0.85, 1.15, roll())];
  const lean = lerp(-0.3, 0.3, roll());
  const base = -0.5 * stretch[1];
  const grown = spots.map(([x, y, z]): Vec => {
    const reach = lerp(0.84, 1.1, roll());
    const height = Math.max(base, y * stretch[1] * reach);
    return [x * stretch[0] * reach + height * lean, height, z * stretch[2] * reach];
  });
  const apart = 0.62 / Math.sqrt(corners / 6);
  const kept: Vec[] = [];
  for (const point of grown) if (kept.every((other) => size(sub(point, other)) > apart)) kept.push(point);
  return hull(kept.length > 5 ? kept : grown);
}

/** A cut stone: rings of corners around one axis, with a flat table on top. */
export function gem(seed: number, sides: number): Mesh {
  const roll = dice(seed + 77_777);
  const between = (low: number, high: number) => lerp(low, high, roll());
  const crown = between(0.24, 0.5);
  const table = between(0.42, 0.68);
  const depth = between(0.7, 1.25);
  const rings: [radius: number, height: number, turn: number][] = [[table, crown, 0]];
  if (roll() > 0.35) rings.push([between(0.8, 0.9), crown * between(0.52, 0.66), 0.5]);
  rings.push([1, 0, roll() > 0.5 ? 0 : 0.5]);
  if (roll() > 0.3) rings.push([between(0.56, 0.7), -depth * between(0.42, 0.52), roll() > 0.5 ? 0 : 0.5]);
  const points: Vec[] = [[0, -depth, 0]];
  for (const [radius, height, turn] of rings) {
    for (let i = 0; i < sides; i += 1) {
      const angle = (2 * Math.PI * (i + 0.5 + turn)) / sides;
      points.push([sin(angle) * radius, height, cos(angle) * radius]);
    }
  }
  return hull(points);
}

export const grown = {
  rock: { name: "Rock", fewest: 8, most: 40, usual: 18 },
  gem: { name: "Gem", fewest: 5, most: 10, usual: 8 },
} as const;
export const biggestSeed = 9999;

export type ShapeRef =
  | { kind: "shape"; id: string; sides?: number }
  | { kind: "rock" | "gem"; seed: number; detail: number }
  | { kind: "own"; name: string; mesh: Mesh; /** The most detailed version that can be folded, for choosing more or fewer faces. */ base: Mesh };

export function meshOf(shape: ShapeRef): Mesh {
  if (shape.kind === "own") return shape.mesh;
  if (shape.kind !== "shape") {
    const { fewest, most } = grown[shape.kind];
    const seed = Math.round(clamp(shape.seed, 1, biggestSeed));
    return (shape.kind === "rock" ? rock : gem)(seed, Math.round(clamp(shape.detail, fewest, most)));
  }
  const recipe = shapeOf(shape.id) ?? shapes[0];
  const [usual, fewest, most] = recipe.sides ?? [0, 0, 0];
  return recipe.make(Math.round(clamp(shape.sides ?? usual, fewest, most)));
}

const known = new WeakMap<object, Solid>();
const named = new Map<string, Solid>();
/** The solid for a shape. The last ones are remembered, since every slider asks again. */
export function solidFor(shape: ShapeRef): Solid {
  if (shape.kind === "own") {
    const had = known.get(shape.mesh);
    if (had) return had;
    const made = solidOf(shape.mesh);
    known.set(shape.mesh, made);
    return made;
  }
  const name = shape.kind === "shape" ? `${shape.id}/${shape.sides ?? ""}` : `${shape.kind}/${shape.seed}/${shape.detail}`;
  const had = named.get(name);
  if (had) return had;
  const made = solidOf(meshOf(shape));
  if (shape.kind === "shape" && found[shape.id] && (shape.sides === undefined || shape.sides === shapeOf(shape.id)?.sides?.[0])) keepPlans(made, readPlans(found[shape.id]));
  if (named.size > 80) named.clear();
  named.set(name, made);
  return made;
}

/** A paper for every face, 0 to 3, so that neighbours differ wherever four papers allow it. */
export function papersFor(shape: ShapeRef, solid: Solid): number[] {
  const own = shape.kind === "shape" ? shapeOf(shape.id)?.paper : undefined;
  if (own) return solid.faces.map((face, i) => own(middle(face.map((id) => solid.points[id])), solid.normals[i]));
  const chosen: number[] = solid.faces.map(() => -1);
  const used = [0, 0, 0, 0];
  const neighbours = solid.sides.map((sides, face) => sides.flatMap((edge) => solid.edges[edge].sides.filter((side) => side.face !== face).map((side) => side.face)));
  // Leaf green goes on the side it stands on, so the sides that show are the livelier papers.
  const base = solid.normals.findIndex((normal) => normal[1] < -0.98);
  if (base >= 0) [chosen[base], used[2]] = [2, 1];
  // The face with the fewest choices left goes next.
  for (let round = base >= 0 ? 1 : 0; round < chosen.length; round += 1) {
    let next = -1;
    let need = -1;
    chosen.forEach((paper, face) => {
      if (paper >= 0) return;
      const taken = new Set(neighbours[face].map((other) => chosen[other]).filter((other) => other >= 0)).size * 100 + neighbours[face].length;
      if (taken > need) [next, need] = [face, taken];
    });
    const clash = [0, 1, 2, 3].map((paper) => neighbours[next].filter((other) => chosen[other] === paper).length * 1000 + used[paper]);
    const paper = clash.indexOf(Math.min(...clash));
    chosen[next] = paper;
    used[paper] += 1;
  }
  return chosen;
}
