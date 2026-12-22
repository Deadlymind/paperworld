// A model from the visitor's own file, made simple enough to fold.
import { maxFaces, type Solid, TooDetailed } from "./mesh";
import { simplify } from "./simplify";
import { type Mesh, ModelError } from "./skin";
import { type ShapeRef, solidFor } from "./solids";
import type { Vec } from "./vec";

export type OwnShape = Extract<ShapeRef, { kind: "own" }>;

/** Triangles a new model starts with when it has more, and the fewest it can be reduced to. */
export const detail = { usual: 120, fewest: 12 } as const;

export const trianglesIn = ({ faces }: Mesh): number => faces.reduce((sum, face) => sum + face.length - 2, 0);

/** What a mesh becomes on paper. The drawings that follow find it already worked out. Throws a ModelError when it cannot be folded. */
const solidIn = (mesh: Mesh): Solid => solidFor({ kind: "own", name: "", mesh, base: mesh });
/** A drawing cannot refuse a model any more, so nothing gets there that has not been folded once. */
function folds(mesh: Mesh): boolean {
  try {
    solidIn(mesh);
    return true;
  } catch (error) {
    if (error instanceof ModelError) return false;
    throw error;
  }
}
/** The same mesh with what the paper needs and no more. */
function tidy(mesh: Mesh): Mesh {
  const { points, faces } = solidIn(mesh);
  // A body that touches itself can fail to come apart when it is cleaned a second time.
  const clean = { points, faces };
  return folds(clean) ? clean : mesh;
}

/**
 * The most detailed version of a model that paper can take. Yields its progress
 * from 0 to 1. Throws a ModelError when the model cannot be folded at all.
 */
export function* foldable(raw: Mesh): Generator<number, Mesh> {
  if (trianglesIn(raw) <= 6000) {
    try {
      return tidy(raw);
    } catch (error) {
      if (!(error instanceof TooDetailed)) throw error;
    }
  }
  return tidy(yield* simplify(raw, maxFaces));
}

function fewer(base: Mesh, most: number): Mesh | undefined {
  try {
    const work = simplify(base, most);
    for (;;) {
      const { done, value } = work.next();
      if (done) return folds(value) ? value : undefined;
    }
  } catch (error) {
    if (error instanceof ModelError) return undefined;
    throw error;
  }
}
/** The same model with at most this many triangles, or with some more where it could not be folded with so few. */
export function reduced(base: Mesh, most: number): Mesh {
  for (let aim = most; aim < trianglesIn(base); aim = Math.ceil(aim * 1.2)) {
    const found = fewer(base, aim);
    if (found) return found;
  }
  return base;
}

export const ownShape = (name: string, base: Mesh): OwnShape => ({ kind: "own", name, base, mesh: trianglesIn(base) > detail.usual * 1.3 ? reduced(base, detail.usual) : base });

const tipped = ({ points, faces }: Mesh, way: "forwards" | "sideways"): Mesh => ({ faces, points: points.map(([x, y, z]): Vec => (way === "forwards" ? [x, -z, y] : [y, -x, z])) });
/** Laid on its next side, for files in which another direction is up. Throws a ModelError when it would lie too flat there. */
export function tip(shape: OwnShape, way: "forwards" | "sideways"): OwnShape {
  const base = tipped(shape.base, way);
  solidIn(base);
  const mesh = shape.mesh === shape.base ? base : tipped(shape.mesh, way);
  return { ...shape, base, mesh: folds(mesh) ? mesh : reduced(base, trianglesIn(mesh)) };
}
