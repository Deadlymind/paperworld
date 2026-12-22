// A model from the visitor's own file, made simple enough to fold.
import { maxFaces, solidOf, TooDetailed } from "./mesh";
import { simplify } from "./simplify";
import type { Mesh } from "./skin";
import type { ShapeRef } from "./solids";
import type { Vec } from "./vec";

export type OwnShape = Extract<ShapeRef, { kind: "own" }>;

/** Triangles a new model starts with when it has more, and the fewest it can be reduced to. */
export const detail = { usual: 120, fewest: 12 } as const;

export const trianglesIn = ({ faces }: Mesh): number => faces.reduce((sum, face) => sum + face.length - 2, 0);

/**
 * The most detailed version of a model that paper can take. Yields its progress
 * from 0 to 1. Throws a ModelError when the model cannot be folded at all.
 */
export function* foldable(raw: Mesh): Generator<number, Mesh> {
  if (trianglesIn(raw) <= 6000) {
    try {
      const { points, faces } = solidOf(raw);
      return { points, faces };
    } catch (error) {
      if (!(error instanceof TooDetailed)) throw error;
    }
  }
  const { points, faces } = solidOf(yield* simplify(raw, maxFaces));
  return { points, faces };
}

/** The same model with at most this many triangles. */
export function reduced(base: Mesh, most: number): Mesh {
  if (most >= trianglesIn(base)) return base;
  const work = simplify(base, most);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

export const ownShape = (name: string, base: Mesh): OwnShape => ({ kind: "own", name, base, mesh: trianglesIn(base) > detail.usual * 1.3 ? reduced(base, detail.usual) : base });

const tipped = ({ points, faces }: Mesh, way: "forwards" | "sideways"): Mesh => ({ faces, points: points.map(([x, y, z]): Vec => (way === "forwards" ? [x, -z, y] : [y, -x, z])) });
/** Laid on its next side, for files in which another direction is up. */
export function tip(shape: OwnShape, way: "forwards" | "sideways"): OwnShape {
  const base = tipped(shape.base, way);
  return { ...shape, base, mesh: shape.mesh === shape.base ? base : tipped(shape.mesh, way) };
}
