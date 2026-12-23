// The gluing guide: what to fold and which two edges meet, as pictures of the half-built model.
import type { Model } from "./design";
import { ink, type Mark } from "./draw";
import { asin, atan2, far } from "./exact";
import { facing, type Frame, lift, poseTab, poseTogether } from "./fold";
import { sceneMarks } from "./picture";
import { eyeOf, look, type Seen, seen, type Sheet, type View } from "./scene";
import { standScene, usualView } from "./table";
import type { Net, Seam } from "./unfold";
import { add, areaOf, type Box, boxOf, clamp, dot, lerp, middle, mul, type Point, size as length, smooth, sub, unit, type Vec } from "./vec";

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

/** Looks at one or two faces from outside, a little from above. */
function viewOf(model: Model, frames: readonly Frame[], shown: ReadonlySet<number>, wanted: readonly number[]): View {
  const { faces } = model.net;
  const normals = wanted.map((face) => facing(frames[face]));
  let out = normals.reduce(add);
  if (length(out) < 0.2) [out] = normals;
  out = unit(out);
  // While most of the net still lies flat, turn towards its printed side too. In a closed model this adds up to nothing.
  const open = faces.reduce<Vec>((sum, { id, part, poly }) => (shown.has(part) ? add(sum, mul(facing(frames[id]), areaOf(poly))) : sum), [0, 0, 0]);
  const paper = faces.reduce((sum, { part, poly }) => sum + (shown.has(part) ? areaOf(poly) : 0), 0);
  out = unit(add(out, mul(open, 1.5 / (paper || 1))));
  const pitch = (asin(clamp(out[1], -1, 1)) * 180) / Math.PI;
  const yaw = far(out[0], out[2]) < 0.15 ? -24 : (atan2(out[0], out[2]) * 180) / Math.PI - 16;
  return { yaw, pitch: clamp(pitch * 0.78 + 10, -50, 72) };
}

/** From where some faces of the finished model are seen best. */
export const viewOfFaces = (model: Model, faces: readonly number[]): View => viewOf(model, model.standing, new Set(model.net.parts.keys()), faces);

/** Shares of every fold after `step` steps, with the folds of the next one at `t`. */
function sharesAt(model: Model, step: number, t: number): number[] {
  const shares = model.net.folds.map(() => 0);
  model.net.steps.forEach(({ folds }, index) => {
    if (index <= step) for (const fold of folds) shares[fold] = index < step ? 1 : t;
  });
  return shares;
}

/** The parts that hang together with one of them. */
function partsWith(net: Net, glued: readonly Seam[], part: number): Set<number> {
  const found = new Set([part]);
  for (let before = 0; before < found.size; ) {
    before = found.size;
    for (const { ends } of glued) {
      const [a, b] = ends.map(({ face }) => net.faces[face].part);
      if (found.has(a)) found.add(b);
      if (found.has(b)) found.add(a);
    }
  }
  return found;
}

/** Who takes part in a step, and where every face is while it happens. */
function workOf(model: Model, step: number) {
  const { net, standing } = model;
  const now = net.steps[step];
  const seam = net.seams[now.seam];
  const partOf = (face: number) => net.faces[face].part;
  // A part hangs on the others by the edge that has added it.
  const glued = net.steps.slice(0, step + 1).filter(({ joins }) => joins === "parts").map((one) => net.seams[one.seam]);
  const joining = now.joins === "parts";
  const groups = seam.ends.map(({ face }) => partsWith(net, joining ? glued.slice(0, -1) : glued, partOf(face)));
  // A new part comes to those that are in hand already.
  if (groups[1].size > groups[0].size || (groups[1].size === groups[0].size && Math.min(...groups[1]) < Math.min(...groups[0]))) groups.reverse();
  const [home, added] = groups;
  // Whatever does not hang together with this edge yet stays off the picture.
  const shown = new Set([...home, ...added]);
  const { root } = net.parts[Math.min(...home)];
  const framesAt = (time: number): Frame[] => {
    const shares = sharesAt(model, step, time >= 1 ? 1 : smooth(time));
    const frames = poseTogether(net, glued, root, standing[root], (_, index) => shares[index]);
    if (!joining || time >= 1) return frames;
    // Square to its edge, so that both edges can be seen.
    const [{ face, a, b }] = seam.ends;
    const [from, to] = [lift(frames[face], a), lift(frames[face], b)];
    const along = unit(sub(to, from));
    const middles = net.faces.filter(({ part }) => added.has(part)).map(({ id, poly }) => middle(poly.map((point) => lift(frames[id], point))));
    const reach = sub(middle(middles), from);
    const away = mul(unit(sub(reach, mul(along, dot(reach, along)))), (1 - smooth(time)) * model.design.height * 0.42);
    return frames.map((frame, id) => (added.has(partOf(id)) ? { ...frame, o: add(frame.o, away) } : frame));
  };
  return { now, seam, shown, partOf, framesAt };
}

/** From where a step is seen best. */
export function stepView(model: Model, step: number): View {
  const { seam, shown, framesAt } = workOf(model, step);
  return viewOf(model, framesAt(1), shown, seam.ends.map(({ face }) => face));
}

/** The half-built model while seam number `step + 1` closes: t = 0 is before, 1 is glued. After the last step it stands there finished. */
export function stepScene(model: Model, step: number, t: number, view: View = step < model.net.steps.length ? stepView(model, step) : usualView(model.design.shape)): StepScene {
  const { net } = model;
  if (step >= net.steps.length) {
    const { seen: all } = standScene(model, view);
    return { seen: all, view, edges: [], focus: boxOf(all.flatMap(({ shape }) => shape)), busy: new Set() };
  }
  const { now, seam, shown, partOf, framesAt } = workOf(model, step);
  const frames = framesAt(t);
  const sheets: Sheet[] = net.faces.filter((face) => shown.has(face.part)).map((face) => ({ key: `f${face.id}`, poly: face.poly, pieces: face.pieces, frame: frames[face.id] }));
  net.seams.forEach((one, index) => {
    if (!one.tab || !shown.has(partOf(one.tab.face))) return;
    // Finished tabs are out of sight, all others wait half folded.
    if (net.steps.some((past, at) => past.seam === index && at < step)) return;
    const frame = poseTab(frames, one, one === seam ? lerp(0.55, 1, t) : 0.5);
    if (frame) sheets.push({ key: `t${index}`, poly: one.tab.poly, pieces: [one.tab.poly], frame });
  });
  const eye = eyeOf(view);
  const busy = new Set<number>(seam.ends.map(({ face }) => face));
  for (const index of now.folds) busy.add(net.folds[index].child.face);
  const all = look(sheets, view);
  const edges = seam.ends.map((end) => [end.a, end.b].map((point) => seen(eye, lift(frames[end.face], point))) as [Point, Point]) as [[Point, Point], [Point, Point]];
  const focus = boxOf([...all.filter(({ key }) => key[0] === "f" && busy.has(Number(key.slice(1)))).flatMap(({ shape }) => shape), ...edges.flat()]);
  return { seen: all, view, edges, focus, busy };
}

/** How a picture is framed: `x` and `y` of the scene lie in its middle. */
export type Framing = { scale: number; x: number; y: number };
/**
 * Close to the seam, but never closer than makes the model recognisable.
 * With `all` nothing is cut off, unless the seam would get too small to work on.
 */
export function framingOf(scene: StepScene, { w, h }: { w: number; h: number }, { most = 1.6, all = false } = {}): Framing {
  const { focus } = scene;
  const whole = boxOf(scene.seen.flatMap(({ shape }) => shape));
  const close = Math.min(w / (focus.w * 1.35), h / (focus.h * 1.35), most);
  const fitting = Math.min(w / whole.w, h / whole.h);
  const [x, y] = [focus.x + focus.w / 2, focus.y + focus.h / 2];
  if (!all) return { scale: Math.min(close, fitting / 0.62), x: lerp(x, whole.x + whole.w / 2, 0.35), y: lerp(y, whole.y + whole.h / 2, 0.35) };
  const scale = Math.min(close, Math.max(fitting, close * 0.45));
  // Where there is not enough room for all of it, the seam decides what is shown.
  const along = (wanted: number, from: number, length: number, room: number) => (length <= room ? from + length / 2 : clamp(wanted, from + room / 2, from + length - room / 2));
  return { scale, x: along(x, whole.x, whole.w, w / scale), y: along(y, whole.y, whole.h, h / scale) };
}

/** The picture of one step as marks in a frame of the given size. */
export function stepMarks(model: Model, step: number, t: number, frame: { w: number; h: number }): Mark[] {
  const scene = stepScene(model, step, t);
  const { scale, x, y } = framingOf(scene, frame);
  const { net, design } = model;
  const marks = sceneMarks(model, scene.seen, { depth: 0.8, outline: 0.22 / scale, white: design.lowInk });
  marks.push(...edgeMarks(scene.edges, String(net.seams[net.steps[step].seam].number), scale));
  return [{ kind: "group", at: [scale, 0, 0, scale, frame.w / 2 - x * scale, frame.h / 2 - y * scale], marks }];
}

/** Both edges lit, a dashed line between their middles, and the number on each. Without a number only the edges are lit. `badge` is the size of the circles around the numbers. */
export function edgeMarks(edges: readonly [Point, Point][], number: string, scale: number, badge = 1): Mark[] {
  const marks: Mark[] = [];
  const mid = edges.map(([a, b]): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  const px = 1 / scale;
  const apart = mid.length > 1 ? far(mid[0][0] - mid[1][0], mid[0][1] - mid[1][1]) : 0;
  const line = (from: Point, to: Point) => `M${from[0].toFixed(2)} ${from[1].toFixed(2)}L${to[0].toFixed(2)} ${to[1].toFixed(2)}`;
  for (const [a, b] of edges) {
    marks.push({ kind: "path", layer: "note", d: line(a, b), line: ink, width: 1.9 * px });
    marks.push({ kind: "path", layer: "note", d: line(a, b), line: "#ffffff", width: 1.1 * px });
  }
  if (!number) return marks;
  const parted = apart > 5.5 * badge * px;
  if (parted) {
    marks.push({ kind: "path", layer: "note", d: line(mid[0], mid[1]), line: "#ffffff", width: 0.9 * px });
    marks.push({ kind: "path", layer: "note", d: line(mid[0], mid[1]), line: ink, width: 0.5 * px, dash: [1.4 * px, 1.1 * px] });
  }
  // Too close for two numbers: one stands between them.
  const spots = parted || mid.length < 2 ? mid : [[lerp(mid[0][0], mid[1][0], 0.5), lerp(mid[0][1], mid[1][1], 0.5)]];
  const r = 2.5 * badge * px;
  const size = (number.length > 2 ? 2.2 : 2.9) * badge * px;
  for (const [x, y] of spots) {
    marks.push({ kind: "path", layer: "note", d: `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0Z`, fill: "#ffffff", line: ink, width: 0.4 * px });
    marks.push({ kind: "text", layer: "note", text: number, at: [1, 0, 0, 1, x, y + size * 0.36], size, fill: ink, align: "middle" });
  }
  return marks;
}
