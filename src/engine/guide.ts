// The gluing guide: what to fold and which two edges meet, as pictures of the half-built model.
import { tone } from "./colour";
import type { Model } from "./design";
import { ink, type Mark } from "./draw";
import { asin, atan2, far } from "./exact";
import { facing, type Frame, lift, pose, poseTab } from "./fold";
import { outlineOf } from "./patterns";
import { eyeOf, look, type Seen, seen, type Sheet, type View } from "./scene";
import type { Seam } from "./unfold";
import { add, areaOf, type Box, boxOf, clamp, lerp, middle, mul, type Point, size as length, smooth, sub, unit, type Vec } from "./vec";

export type StepScene = {
  seen: Seen[];
  view: View;
  /** The two edges that meet, on screen. */
  edges: [Point, Point][];
  /** The part of the picture that matters. */
  focus: Box;
  /** Faces that are bent or joined in this step. */
  busy: Set<number>;
};

/** Looks at the seam from outside, a little from above. `frames` is the model with the seam closed. */
function viewOf(model: Model, frames: readonly Frame[], shown: ReadonlySet<number>, seam: Seam): View {
  const { faces } = model.net;
  const [one, two] = seam.ends.map(({ face }) => facing(frames[face]));
  let out = add(one, two);
  if (length(out) < 0.2) out = one;
  out = unit(out);
  // While most of the net still lies flat, turn towards its printed side too. In a closed model this adds up to nothing.
  const open = faces.reduce((sum, { id, part, poly }): Vec => (shown.has(part) ? add(sum, mul(facing(frames[id]), areaOf(poly))) : sum), [0, 0, 0]);
  const paper = faces.reduce((sum, { part, poly }) => sum + (shown.has(part) ? areaOf(poly) : 0), 0);
  out = unit(add(out, mul(open, 1.5 / (paper || 1))));
  const pitch = (asin(clamp(out[1], -1, 1)) * 180) / Math.PI;
  const yaw = far(out[0], out[2]) < 0.15 ? -24 : (atan2(out[0], out[2]) * 180) / Math.PI - 16;
  return { yaw, pitch: clamp(pitch * 0.78 + 10, -50, 72) };
}

/** Shares of every fold after `step` steps, with the folds of the next one at `t`. */
function sharesAt(model: Model, step: number, t: number): number[] {
  const shares = model.net.folds.map(() => 0);
  model.net.steps.forEach(({ folds }, index) => {
    if (index <= step) for (const fold of folds) shares[fold] = index < step ? 1 : t;
  });
  return shares;
}

/** The half-built model while seam number `step + 1` closes: t = 0 is before, 1 is glued. */
export function stepScene(model: Model, step: number, t: number): StepScene {
  const { net, standing } = model;
  const now = net.steps[step];
  const seam = net.seams[now.seam];
  const partOf = (face: number) => net.faces[face].part;
  const [home, away] = seam.ends.map((end) => partOf(end.face)).sort((a, b) => a - b);
  const joining = now.joins === "parts";
  // While parts are glued one by one, the others stay off the picture.
  const shown = new Set<number>([home, away]);
  const joined = new Set<number>();
  if (joining) {
    net.steps.slice(0, step).forEach((before) => {
      if (before.joins === "parts") for (const end of net.seams[before.seam].ends) joined.add(partOf(end.face));
    });
    for (const part of joined) shown.add(part);
  }
  const shares = joining ? net.folds.map(() => 1) : sharesAt(model, step, smooth(t));
  const heart: Vec = [0, model.design.height / 2, 0];
  const incoming = joining ? (joined.has(away) && !joined.has(home) ? home : away) : -1;
  const moved = joining && !(joined.has(home) && joined.has(away));
  const rootsAt = (time: number) => net.parts.map(({ root, faces }, part): Frame => {
    const frame = standing[root];
    if (!moved || part !== incoming) return frame;
    const centre = middle(faces.map((face) => middle(net.faces[face].poly.map((point) => lift(standing[face], point)))));
    const out = sub(centre, heart);
    const reach = Math.max(length(out), model.design.height * 0.12);
    return { ...frame, o: add(frame.o, mul(out, ((1 - smooth(time)) * model.design.height * 0.42) / reach)) };
  });
  const frames = pose(net, rootsAt(t), (_, index) => shares[index]);
  const sheets: Sheet[] = net.faces.filter((face) => shown.has(face.part)).map((face) => ({ key: `f${face.id}`, poly: face.poly, pieces: face.pieces, frame: frames[face.id] }));
  net.seams.forEach((one, index) => {
    if (!one.tab || !shown.has(partOf(one.tab.face))) return;
    // Finished tabs are out of sight, all others wait half folded.
    const done = net.steps.some((past, at) => past.seam === index && at < step);
    if (done || (joining && one !== seam && shown.has(partOf(one.ends[0].face)) && shown.has(partOf(one.ends[1].face)) && partOf(one.ends[0].face) === partOf(one.ends[1].face))) return;
    const frame = poseTab(frames, one, one === seam ? lerp(0.55, 1, t) : 0.5);
    if (frame) sheets.push({ key: `t${index}`, poly: one.tab.poly, pieces: [one.tab.poly], frame });
  });
  const closed = joining ? net.folds.map(() => 1) : sharesAt(model, step, 1);
  const view = viewOf(model, pose(net, rootsAt(1), (_, index) => closed[index]), shown, seam);
  const eye = eyeOf(view);
  const busy = new Set<number>(seam.ends.map(({ face }) => face));
  for (const index of now.folds) busy.add(net.folds[index].child.face);
  const all = look(sheets, view);
  const edges = seam.ends.map((end) => [end.a, end.b].map((point) => seen(eye, lift(frames[end.face], point))) as [Point, Point]) as [[Point, Point], [Point, Point]];
  const focus = boxOf([...all.filter(({ key }) => key[0] === "f" && busy.has(Number(key.slice(1)))).flatMap(({ shape }) => shape), ...edges.flat()]);
  return { seen: all, view, edges, focus, busy };
}

/** The picture of one step as marks in a frame of the given size. */
export function stepMarks(model: Model, step: number, t: number, frame: { w: number; h: number }): Mark[] {
  const scene = stepScene(model, step, t);
  const { focus } = scene;
  const whole = boxOf(scene.seen.flatMap(({ shape }) => shape));
  // Close to the seam, but never closer than makes the model recognisable.
  const [w, h] = [Math.max(focus.w * 1.35, whole.w * 0.62), Math.max(focus.h * 1.35, whole.h * 0.62)];
  const scale = Math.min(frame.w / w, frame.h / h, 1.6);
  const pull = 0.35;
  const [x, y] = [lerp(focus.x + focus.w / 2, whole.x + whole.w / 2, pull), lerp(focus.y + focus.h / 2, whole.y + whole.h / 2, pull)];
  const at = [scale, 0, 0, scale, frame.w / 2 - x * scale, frame.h / 2 - y * scale] as const;
  const thin = 0.22 / scale;
  const marks: Mark[] = [];
  const { art, net, design } = model;
  for (const { key, shape, matrix, front, shade } of scene.seen) {
    const id = Number(key.slice(1));
    const tab = key[0] === "t";
    const base = tab || !front || design.lowInk ? "#ffffff" : art[id].fill;
    marks.push({ kind: "path", layer: "colour", d: outlineOf(shape), fill: tone(base, shade * (tab ? 0.6 : 0.8)), line: ink, width: thin });
    const pattern = !tab && front && !design.lowInk ? art[id].pattern : null;
    if (pattern) marks.push({ kind: "group", at: matrix, marks: [{ kind: "path", layer: "colour", d: pattern.d, fill: tone(pattern.colour, shade * 0.8) }] });
    if (!tab && front && art[id].label) {
      const { label, ink: own } = art[id];
      const [a, b, c, d, e, f] = label.at;
      marks.push({ kind: "group", at: matrix, marks: [{ kind: "text", layer: "colour", text: label.text, at: [a, b, c, d, e + c * label.size * 0.35, f + d * label.size * 0.35], size: label.size, fill: design.lowInk ? ink : own, align: "middle", own: true }] });
    }
  }
  marks.push(...edgeMarks(scene.edges, String(net.seams[net.steps[step].seam].number), scale));
  return [{ kind: "group", at: [...at], marks }];
}

/** Both edges lit, a dashed line between their middles, and the number on each. */
export function edgeMarks(edges: readonly [Point, Point][], number: string, scale: number): Mark[] {
  const marks: Mark[] = [];
  const mid = edges.map(([a, b]): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  const px = 1 / scale;
  const apart = mid.length > 1 ? far(mid[0][0] - mid[1][0], mid[0][1] - mid[1][1]) : 0;
  const line = (from: Point, to: Point) => `M${from[0].toFixed(2)} ${from[1].toFixed(2)}L${to[0].toFixed(2)} ${to[1].toFixed(2)}`;
  for (const [a, b] of edges) {
    marks.push({ kind: "path", layer: "note", d: line(a, b), line: ink, width: 1.9 * px });
    marks.push({ kind: "path", layer: "note", d: line(a, b), line: "#ffffff", width: 1.1 * px });
  }
  if (apart > 5.5 * px) marks.push({ kind: "path", layer: "note", d: line(mid[0], mid[1]), line: ink, width: 0.5 * px, dash: [1.4 * px, 1.1 * px] });
  const spots = apart > 5.5 * px ? mid : mid.slice(0, 1);
  const r = 2.5 * px;
  for (const [x, y] of spots) {
    marks.push({ kind: "path", layer: "note", d: `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0Z`, fill: "#ffffff", line: ink, width: 0.4 * px });
    marks.push({ kind: "text", layer: "note", text: number, at: [1, 0, 0, 1, x, y + (number.length > 2 ? 0.8 : 1.05) * px], size: (number.length > 2 ? 2.2 : 2.9) * px, fill: ink, align: "middle" });
  }
  return marks;
}
