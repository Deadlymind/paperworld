"use client";
// The half-built model: one edge after the other closes, in the order in which they are glued.
import { Pause, Play } from "lucide-react";
import { type Ref, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Model } from "@/engine/design";
import { type Framing, framingOf, type StepScene, stepScene, stepView } from "@/engine/guide";
import { type Found, inScene } from "@/engine/hit";
import { sceneMarks } from "@/engine/picture";
import type { View } from "@/engine/scene";
import { usualView } from "@/engine/table";
import { boxOf, clamp, lerp, type Point } from "@/engine/vec";
import { plural, t } from "@/i18n";
import { Marks } from "@/paper/Marks";
import { calm, useGlide, useSize, useTween } from "@/paper/motion";
import { needsTape, stepText } from "@/words";
import { Board, plainLens, type Press, type Room, usualRoom, zoomed } from "./Board";
import { LitEdges } from "./Lit";

/** Far enough apart to see both edges and the tab between them. */
const apart = 0.42;
const straight = { yaw: 0, pitch: 0 };
type Camera = { view: View; framing: Framing };

/** The finished model in the middle, all of it. */
function wholeOf({ seen }: StepScene, { width, height }: Room): Framing {
  const box = boxOf(seen.flatMap(({ shape }) => shape));
  return { scale: 0.72 * Math.min(width / box.w, height / box.h), x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

export type Steps = {
  /** Glues this edge and goes on to the next one. */
  forward: () => void;
};
type Props = {
  model: Model;
  /** Counted from 0. The number of steps means that the model is finished. */
  at: number;
  onStep: (at: number) => void;
  onPress: (found: Found, press: Press) => void;
  steps: Ref<Steps>;
};

export function StepView({ model, at, onStep, onPress, steps }: Props) {
  const board = useRef<HTMLDivElement>(null);
  const room = useSize(board) ?? usualRoom;
  const { net, design } = model;
  const count = net.steps.length;
  const done = at >= count;
  const step = Math.min(at, count - 1);
  const { value: closed, set: setClosed, to: close } = useTween(done ? 1 : apart);
  const { value: way, set: setWay, to: travel } = useTween(1);
  const lens = useGlide([plainLens.zoom, plainLens.x, plainLens.y]);
  const { set: setLens } = lens;
  const [turned, setTurned] = useState(straight);
  const [playing, setPlaying] = useState(false);

  // The camera travels from where it is to the next edge.
  const from = useRef<Camera | null>(null);
  const last = useRef<Camera | null>(null);
  const before = useRef(at);
  useLayoutEffect(() => {
    if (before.current === at) return;
    before.current = at;
    from.current = last.current;
    setClosed(at >= count ? 1 : apart);
    setLens([plainLens.zoom, plainLens.x, plainLens.y]);
    setTurned(straight);
    setWay(0);
    void travel(1, 420);
  }, [at, count, setClosed, setLens, setWay, travel]);

  const goal = useMemo(() => (done ? usualView(design.shape) : stepView(model, step)), [model, step, done, design.shape]);
  const origin = way < 1 ? from.current : null;
  const view = useMemo<View>(() => {
    const start = origin?.view ?? goal;
    const round = ((((goal.yaw - start.yaw) % 360) + 540) % 360) - 180;
    return { yaw: start.yaw + round * way + turned.yaw, pitch: clamp(lerp(start.pitch, goal.pitch, way) + turned.pitch, -88, 88) };
  }, [goal, origin, way, turned]);
  const scene = useMemo(() => stepScene(model, done ? count : step, closed, view), [model, step, done, count, closed, view]);
  const marks = useMemo(() => sceneMarks(model, scene.seen, { numbers: design.numbers }), [model, scene, design.numbers]);

  const wanted = done ? wholeOf(scene, room) : framingOf(scene, { w: room.width * 0.9, h: room.height * 0.84 }, { most: (Math.min(room.width, room.height) * 1.5) / design.height, all: true });
  const framing: Framing = origin ? { scale: lerp(origin.framing.scale, wanted.scale, way), x: lerp(origin.framing.x, wanted.x, way), y: lerp(origin.framing.y, wanted.y, way) } : wanted;
  useLayoutEffect(() => {
    last.current = { view, framing };
  });
  const [zoom, x, y] = lens.value;
  const scale = framing.scale * zoom;
  const [cx, cy] = [framing.x - x / scale, framing.y - y / scale];
  const inside = ([px, py]: Point): Point => [px / scale + cx, py / scale + cy];

  const go = (next: number) => {
    setPlaying(false);
    onStep(clamp(next, 0, count));
  };
  const forward = async () => {
    if (done) return go(0);
    setPlaying(false);
    // Pressed again while the edge is still closing: straight on to the next one.
    if (closed > apart + 0.02 || (await close(1, 420))) onStep(Math.min(at + 1, count));
  };
  useImperativeHandle(steps, () => ({ forward: () => void forward() }));

  // Playing closes one edge after the other until the model is finished.
  useEffect(() => {
    if (!playing) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let on = true;
    const pause = (time: number) =>
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, time);
      });
    void (async () => {
      await pause(calm() ? 900 : 620);
      if (!on || !(await close(1, 520)) || !on) return;
      if (calm()) await pause(500);
      if (!on) return;
      if (at + 1 >= count) setPlaying(false);
      onStep(Math.min(at + 1, count));
    })();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [playing, at, count, close, onStep]);

  return (
    <>
      <p className="step-words" aria-live={playing ? "off" : "polite"}>
        {!count ? "There is nothing to glue. Fold it along the dashed lines." : done ? plural(count, "Finished after {count} edge.", "Finished after {count} edges.") : stepText(model, step)}
      </p>
      <Board
        board={board}
        room={room}
        label={t("The half-built model. Arrow keys turn it, plus and minus change the distance.")}
        onDrag={(dx, dy, slide) => {
          if (slide) setLens(([zoom, x, y]) => [zoom, x + dx, y + dy]);
          else setTurned(({ yaw, pitch }) => ({ yaw: yaw - dx * 0.5, pitch: clamp(goal.pitch + pitch + dy * 0.45, -88, 88) - goal.pitch }));
        }}
        onZoom={(by) =>
          setLens(([zoom, x, y]) => {
            const next = zoomed({ zoom, x, y }, by);
            return [next.zoom, next.x, next.y];
          })
        }
        onReset={() => {
          setTurned(straight);
          void lens.to([plainLens.zoom, plainLens.x, plainLens.y], 200);
        }}
        onPoint={() => undefined}
        onPress={(point, press) => onPress(inScene(model, scene.seen, inside(point), (press.touch ? 18 : 9) / scale), press)}
      >
        <g transform={`scale(${scale.toFixed(4)}) translate(${(-cx).toFixed(3)} ${(-cy).toFixed(3)})`}>
          <Marks marks={marks} />
          {done ? null : <LitEdges edges={scene.edges} number={net.seams[net.steps[step].seam].number} scale={scale} />}
        </g>
      </Board>
      <div className="stage-tools">
        <button type="button" className="button button-white" disabled={at === 0} onClick={() => go(at - 1)}>
          Back
        </button>
        <button type="button" className="button button-ink" disabled={!count} onClick={() => void forward()}>
          {done ? "Start again" : needsTape(model, step) ? "Tape this edge" : "Glue this edge"}
        </button>
        <button
          type="button"
          className="quiet-button"
          disabled={!count}
          onClick={() => {
            if (done) onStep(0);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause size={18} strokeWidth={2} aria-hidden="true" /> : <Play size={18} strokeWidth={2} aria-hidden="true" />}
          <span>{playing ? "Pause" : "Play all"}</span>
        </button>
      </div>
    </>
  );
}
