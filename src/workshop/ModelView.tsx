"use client";
// The model on the table: turn it, pull it apart, point at its edges.
import { Minus, Plus, RotateCcw } from "lucide-react";
import { type CSSProperties, type Ref, type RefObject, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from "react";
import { type Model, sameKind } from "@/engine/design";
import { far } from "@/engine/exact";
import { facing, lift } from "@/engine/fold";
import { type Framing, viewOfFaces } from "@/engine/guide";
import { type Found, inScene } from "@/engine/hit";
import { sceneMarks } from "@/engine/picture";
import { eyeOf, seen as seenFrom, type View } from "@/engine/scene";
import { edgeSeen, lyingBox, type TableScene, tableScene, usualView } from "@/engine/table";
import type { Net } from "@/engine/unfold";
import { boxOf, clamp, dot, lerp, type Point, smooth } from "@/engine/vec";
import { t } from "@/i18n";
import { oneShape } from "@/paper/Folded";
import { Marks } from "@/paper/Marks";
import { useGlide, useSize, useTween } from "@/paper/motion";
import { sentence, written } from "@/words";
import { Board, type Lens, plainLens, type Press, type Room, usualRoom, zoomed } from "./Board";
import type { Pose } from "./exports";
import { HiddenEdge, LitEdges, type Marked, Outlines } from "./Lit";

/** What the rest of the workshop can ask of the model on the table. */
export type Stage = {
  /** Pulls it apart along its hinges, or closes it. */
  toggle: () => void;
  /** Lets the faces float apart, or puts them back. */
  scatter: () => void;
  reset: () => void;
  zoom: (by: number) => void;
  /** Turns the closed model until one of these faces can be seen well. */
  show: (faces: readonly number[]) => void;
};
export type Memory = Pose & { lens: Lens };

const reaches = new WeakMap<Net, number>();
/** The widest the standing model gets while it turns, measured from its axis. */
function reachOf({ net, standing }: Model): number {
  const had = reaches.get(net);
  if (had) return had;
  let reach = 1;
  for (const { id, poly } of net.faces) {
    for (const point of poly) {
      const [x, , z] = lift(standing[id], point);
      reach = Math.max(reach, far(x, z));
    }
  }
  reaches.set(net, reach);
  return reach;
}

const margin = 72;
/** The part of the scene that the board shows, so that nothing jumps while the model turns or opens. */
function framingFor(model: Model, { eye, raised }: TableScene, { open, apart }: Pose, { width, height }: Room, { zoom, x, y }: Lens): Framing {
  const tall = model.design.height;
  const loose = apart * tall * 0.34;
  const reach = reachOf(model) + loose;
  // The height is written beside the model, so it gets a margin there.
  const standing = Math.min((width - 2 * margin) / (2 * reach), (0.88 * height) / (2 * (reach * 0.62 + (tall / 2 + loose) * 0.92)));
  const paper = lyingBox(model);
  const lying = 0.92 * Math.min(width / paper.w, height / paper.h);
  const flat = smooth(open);
  const scale = standing ** (1 - flat) * lying ** flat * zoom;
  const [cx, cy] = seenFrom(eye, [0, tall / 2 + raised, 0]);
  return { scale, x: lerp(cx, paper.x + paper.w / 2, flat) - x / scale, y: lerp(cy, paper.y + paper.h / 2, flat) - y / scale };
}

/** How tall the finished model is, written beside it. */
function Height({ model, scene, scale, left }: { model: Model; scene: TableScene; scale: number; /** The edge of the board. */ left: number }) {
  const { height } = model.design;
  const box = boxOf(scene.seen.flatMap(({ shape }) => shape));
  const x = Math.max(box.x - 20 / scale, left + margin / scale);
  const [low, high] = [seenFrom(scene.eye, [0, 0, 0])[1], seenFrom(scene.eye, [0, height, 0])[1]];
  const tick = 5 / scale;
  return (
    <g>
      <path d={`M${x - tick} ${low}H${x + tick}M${x - tick} ${high}H${x + tick}M${x} ${low}V${high}`} fill="none" stroke="var(--on-table)" strokeWidth={2 / scale} />
      <text x={x - 9 / scale} y={(low + high) / 2 + 5 / scale} fontSize={16 / scale} textAnchor="end" fill="var(--on-table)">
        {sentence(t("{length} mm", { length: written(height) }))}
      </text>
    </g>
  );
}

type Props = {
  model: Model;
  marked: Marked;
  onPoint: (found: Found | null) => void;
  onPress: (found: Found, press: Press) => void;
  stage: Ref<Stage>;
  /** Outlives this view, so that the model stands as it was left. */
  memory: RefObject<Memory>;
};

export function ModelView({ model, marked, onPoint, onPress, stage, memory }: Props) {
  const board = useRef<HTMLDivElement>(null);
  const room = useSize(board) ?? usualRoom;
  const start = memory.current;
  const turn = useGlide([start.view.yaw, start.view.pitch]);
  const open = useTween(start.open);
  const apart = useTween(start.apart);
  const lens = useGlide([start.lens.zoom, start.lens.x, start.lens.y]);
  const [zoom, x, y] = lens.value;
  const view = useMemo<View>(() => ({ yaw: turn.value[0], pitch: turn.value[1] }), [turn.value]);

  useEffect(() => {
    memory.current = { open: open.value, apart: apart.value, view, lens: { zoom, x, y } };
  });

  const { shape } = model.design;
  const reset = (time = 320) => {
    const usual = usualView(shape);
    // The short way round, however often it was turned.
    void turn.to([usual.yaw + 360 * Math.round((view.yaw - usual.yaw) / 360), usual.pitch], time);
    void lens.to([plainLens.zoom, plainLens.x, plainLens.y], time);
  };
  // Another model shows its best side.
  const shown = useRef(shape);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = shape;
    // One rock after the other may be looked at from the side the visitor has chosen.
    if (before === shape || sameKind(before, shape) || (before.kind === shape.kind && shape.kind !== "shape" && shape.kind !== "own")) return;
    const usual = usualView(shape);
    turn.set([usual.yaw, usual.pitch]);
    lens.set([plainLens.zoom, plainLens.x, plainLens.y]);
  }, [shape, turn, lens]);

  const toggle = () => {
    if (apart.value > 0) void apart.to(0, 260);
    void open.to(open.value > 0.5 ? 0 : 1, 900);
  };
  const scatter = () => {
    if (open.value > 0) void open.to(0, 420);
    void apart.to(apart.value > 0.5 ? 0 : 1, 420);
  };
  const closer = (by: number, time = 0) => {
    if (time) {
      const next = zoomed({ zoom, x, y }, by);
      void lens.to([next.zoom, next.x, next.y], time);
      return;
    }
    lens.set(([zoom, x, y]) => {
      const next = zoomed({ zoom, x, y }, by);
      return [next.zoom, next.x, next.y];
    });
  };
  useImperativeHandle(stage, () => ({
    toggle,
    scatter,
    reset,
    zoom: (by) => closer(by, 160),
    show: (faces) => {
      if (open.value > 0.3 || !faces.length) return;
      const { back } = eyeOf(view);
      if (faces.some((face) => dot(facing(model.standing[face]), back) > 0.3)) return;
      const wanted = viewOfFaces(model, faces);
      void turn.to([wanted.yaw + 360 * Math.round((view.yaw - wanted.yaw) / 360), wanted.pitch], 420);
    },
  }));

  const pose: Pose = { open: open.value, apart: apart.value, view };
  const scene = useMemo(() => tableScene(model, { open: open.value, view, climb: true, turned: 0, apart: apart.value }), [model, open.value, view, apart.value]);
  const near = smooth(open.value);
  const marks = useMemo(() => sceneMarks(model, scene.seen, { depth: 1 - smooth((near - 0.7) / 0.3), numbers: model.design.numbers }), [model, scene, near]);
  const camera = framingFor(model, scene, pose, room, { zoom, x, y });
  const { scale } = camera;

  const inside = ([px, py]: Point): Point => [px / scale + camera.x, py / scale + camera.y];
  const drag = (dx: number, dy: number, slide: boolean) => {
    // Flat on the table there is nothing to turn.
    if (slide || near > 0.9) lens.set(([zoom, x, y]) => [zoom, x + dx, y + dy]);
    else turn.set(([yaw, pitch]) => [yaw - dx * 0.5, clamp(pitch + dy * 0.45, -88, 88)]);
  };

  const { lit, pointed, selected } = marked;
  const showing = new Set(scene.seen.map(({ key }) => key));
  const ends = lit?.ends.map((end) => ({ edge: edgeSeen(scene, end), here: showing.has(`f${end.face}`) })) ?? [];
  const front = ends.filter(({ here }) => here).map(({ edge }) => edge);
  const shapesOf = (faces: Iterable<number>) => {
    const wanted = new Set([...faces].map((id) => `f${id}`));
    return scene.seen.filter(({ key }) => wanted.has(key)).map(({ shape }) => shape);
  };
  const percent = Math.round(open.value * 100);

  return (
    <>
      <Board
        board={board}
        room={room}
        label={t("The model. Arrow keys turn it, plus and minus change the distance.")}
        onDrag={drag}
        onZoom={closer}
        onReset={reset}
        onPoint={(at) => onPoint(at ? inScene(model, scene.seen, inside(at), 9 / scale) : null)}
        onPress={(at, press) => onPress(inScene(model, scene.seen, inside(at), (press.touch ? 18 : 9) / scale), press)}
      >
        <g transform={`scale(${scale.toFixed(4)}) translate(${(-camera.x).toFixed(3)} ${(-camera.y).toFixed(3)})`}>
          {/* From below, the table is in the way of its own shadow. */}
          {scene.view.pitch > 0 ? <path d={oneShape(scene.cast)} className="cast" opacity={clamp(scene.view.pitch / 8, 0, 1)} /> : null}
          <Marks marks={marks} />
          <Outlines shapes={shapesOf(selected)} scale={scale} firm />
          {pointed === null || selected.has(pointed) ? null : <Outlines shapes={shapesOf([pointed])} scale={scale} />}
          {lit && front.length ? <LitEdges edges={front} number={lit.number} scale={scale} /> : null}
          {ends.length && !front.length ? <HiddenEdge edge={ends[0].edge} scale={scale} /> : null}
          {near < 0.02 && apart.value < 0.02 && Math.abs(view.pitch) < 58 ? <Height model={model} scene={scene} scale={scale} left={camera.x - room.width / 2 / scale} /> : null}
        </g>
      </Board>
      <div className="stage-tools">
        <label className="pull-apart">
          <span>Pull apart</span>
          <input type="range" min={0} max={100} step={1} value={percent} style={{ "--at": `${percent}%` } as CSSProperties} aria-valuetext={t("{count} % open", { count: percent })} onChange={(event) => {
            if (apart.value > 0) void apart.to(0, 200);
            open.set(Number(event.currentTarget.value) / 100);
          }} />
        </label>
        <button type="button" className="quiet-button" aria-pressed={apart.value > 0.5} onClick={scatter}>
          {apart.value > 0.5 ? "Reassemble" : "Separate faces"}
        </button>
        <span className="tool-group">
          <button type="button" className="tool-button" aria-label="Zoom out" onClick={() => closer(0.8, 160)}>
            <Minus size={20} strokeWidth={2} aria-hidden="true" />
          </button>
          <button type="button" className="tool-button" aria-label="Zoom in" onClick={() => closer(1.25, 160)}>
            <Plus size={20} strokeWidth={2} aria-hidden="true" />
          </button>
          <button type="button" className="tool-button" aria-label="Reset camera" onClick={() => reset()}>
            <RotateCcw size={19} strokeWidth={2} aria-hidden="true" />
          </button>
        </span>
      </div>
    </>
  );
}
