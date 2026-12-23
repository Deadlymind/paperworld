// Puts flat paper into space. Every face knows where its sheet coordinates go:
// a point (x, y) of the net lies at o + x·u + y·d, printed side towards d × u.
import { acos, cos, far, sin } from "./exact";
import type { Solid } from "./mesh";
import { add, cross, lerp, mul, type Point, sub, unit, type Vec } from "./vec";
import { carried, type Fold, type Net, type Seam } from "./unfold";

export type Frame = { o: Vec; u: Vec; d: Vec };
export const lift = ({ o, u, d }: Frame, [x, y]: Point): Vec => [o[0] + u[0] * x + d[0] * y, o[1] + u[1] * x + d[1] * y, o[2] + u[2] * x + d[2] * y];
export const facing = ({ u, d }: Frame): Vec => cross(d, u);

/** Where the first face of each part sits in the finished model, which stands on height 0. */
export function finished(solid: Solid, net: Net): Frame[] {
  return net.parts.map(({ root }) => {
    const corners = solid.faces[root].map((id): Vec => {
      const [x, y, z] = solid.points[id];
      return [x * net.height, (y + 0.5) * net.height, z * net.height];
    });
    const { poly } = net.faces[root];
    const along = unit(sub(corners[1], corners[0]));
    const inwards = cross(solid.normals[root], along);
    const length = far(poly[1][0] - poly[0][0], poly[1][1] - poly[0][1]);
    const [c, s] = [(poly[1][0] - poly[0][0]) / length, (poly[1][1] - poly[0][1]) / length];
    const u = add(mul(along, c), mul(inwards, s));
    const d = sub(mul(along, s), mul(inwards, c));
    return { o: sub(corners[0], add(mul(u, poly[0][0]), mul(d, poly[0][1]))), u, d };
  });
}

/** Turns paper around the line a→b, away from the reader for positive angles. The turned side lies to the right of a→b. */
function hinge({ o, u, d }: Frame, a: Point, b: Point, angle: number): Frame {
  const length = far(b[0] - a[0], b[1] - a[1]) || 1;
  const [c, s] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const along = add(mul(u, c), mul(d, s));
  const across = add(mul(u, -s), mul(d, c));
  const up = cross(d, u);
  const bent = sub(mul(across, cos(angle)), mul(up, sin(angle)));
  const nextU = sub(mul(along, c), mul(bent, s));
  const nextD = add(mul(along, s), mul(bent, c));
  const pivot = lift({ o, u, d }, a);
  return { o: sub(pivot, add(mul(nextU, a[0]), mul(nextD, a[1]))), u: nextU, d: nextD };
}

/** The place of every face when each fold is folded by its share: 0 is flat, 1 is finished. */
export function pose(net: Net, roots: readonly Frame[], folded: (fold: Fold, index: number) => number): Frame[] {
  const frames: Frame[] = [];
  net.parts.forEach((part, index) => {
    frames[part.root] = roots[index];
  });
  // Folds are listed from the middle outwards, so the parent is always placed already.
  net.folds.forEach((fold, index) => {
    const { parent, child, angle } = fold;
    frames[child.face] = hinge(frames[parent.face], parent.a, parent.b, angle * folded(fold, index));
  });
  return frames;
}

/** The place of every face that hangs together with one of them, by folds or by edges that are glued. Other parts have none. */
export function poseTogether(net: Net, glued: readonly Seam[], face: number, frame: Frame, folded: (fold: Fold, index: number) => number): Frame[] {
  const ways: { to: number; place: (from: Frame) => Frame }[][] = net.faces.map(() => []);
  net.folds.forEach((fold, index) => {
    const { parent, child, angle } = fold;
    const bent = angle * folded(fold, index);
    ways[parent.face].push({ to: child.face, place: (from) => hinge(from, parent.a, parent.b, bent) });
    ways[child.face].push({ to: parent.face, place: (from) => hinge(from, parent.a, parent.b, -bent) });
  });
  for (const { ends, angle } of glued) {
    ends.forEach((end, i) => {
      const other = ends[1 - i];
      ways[end.face].push({
        to: other.face,
        place: (from) => {
          // The other part lies elsewhere on the paper, so its own millimetres start from another corner.
          const plane = hinge(from, end.a, end.b, angle);
          const [o, u, d] = carried([[0, 0], [1, 0], [0, 1]], other, end).map((point) => lift(plane, point));
          return { o, u: sub(u, o), d: sub(d, o) };
        },
      });
    });
  }
  const frames: Frame[] = [];
  frames[face] = frame;
  const reached = [face];
  for (const from of reached) {
    for (const { to, place } of ways[from]) {
      if (frames[to]) continue;
      frames[to] = place(frames[from]);
      reached.push(to);
    }
  }
  return frames;
}

/** The place of a tab, folded by its share under the face it will be glued to. */
export function poseTab(frames: readonly Frame[], seam: Seam, share: number): Frame | undefined {
  if (!seam.tab) return undefined;
  const end = seam.ends[0].face === seam.tab.face && seam.ends[0].side === seam.tab.side ? seam.ends[0] : seam.ends[1];
  return hinge(frames[end.face], end.a, end.b, seam.angle * share);
}

/** Turns one frame into another along the shortest way. */
export function blendFrames(a: Frame, b: Frame, t: number, pivot: Point): Frame {
  const p = turnOf(a);
  let q = turnOf(b);
  let along = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3];
  if (along < 0) {
    q = [-q[0], -q[1], -q[2], -q[3]];
    along = -along;
  }
  const angle = acos(Math.min(1, along));
  const [s, r] = angle < 1e-4 ? [1 - t, t] : [sin((1 - t) * angle) / sin(angle), sin(t * angle) / sin(angle)];
  const [w, x, y, z] = p.map((value, i) => value * s + q[i] * r);
  const u: Vec = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)];
  const d: Vec = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
  const from = lift(a, pivot);
  const to = lift(b, pivot);
  const at: Vec = [lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t)];
  return { o: sub(at, add(mul(u, pivot[0]), mul(d, pivot[1]))), u, d };
}
type Turn = [number, number, number, number];
function turnOf({ u, d }: Frame): Turn {
  const n = cross(u, d);
  const [m00, m10, m20] = u;
  const [m01, m11, m21] = d;
  const [m02, m12, m22] = n;
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    return [s / 4, (m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [(m21 - m12) / s, s / 4, (m01 + m10) / s, (m02 + m20) / s];
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m02 - m20) / s, (m01 + m10) / s, s / 4, (m12 + m21) / s];
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m10 - m01) / s, (m02 + m20) / s, (m12 + m21) / s, s / 4];
}

/** How far each face hangs from the middle of its part, counted in folds. */
export function depths(net: Net): number[] {
  const depth: number[] = net.faces.map(() => 0);
  for (const { parent, child } of net.folds) depth[child.face] = depth[parent.face] + 1;
  return depth;
}

