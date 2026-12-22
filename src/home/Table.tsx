"use client";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { Model } from "@/engine/design";
import { cutLine, pageMarks } from "@/engine/draw";
import { outlineOf } from "@/engine/patterns";
import { shapeOf } from "@/engine/solids";
import { matrixText } from "@/engine/svg";
import { tableScene } from "@/engine/table";
import { clamp, compose, type Matrix, smooth, through, turn } from "@/engine/vec";
import { t } from "@/i18n";
import { Folded, oneShape } from "@/paper/Folded";
import { Marks } from "@/paper/Marks";
import { calm, useSize, useTween } from "@/paper/motion";
import { useLocale } from "@/use-locale";
import { sheetWords, shapeName } from "@/words";
import { Ear } from "./Ear";
import { Models } from "./Models";
import { nameOfShape, useHome, workshopLink } from "./state";

/** Width and height of the stage in the units of its drawing. */
const stage = { w: 220, h: 200 };
/** Loose sheets on the table: name, place of the middle in millimetres, angle. */
const scraps: readonly [string, number, number, number][] = [
  ["sun", 20, -206, 14],
  ["tomato", 262, 190, -22],
  ["leaf", -140, 370, 9],
];
const scrap = "M-105 -148.5H105V148.5H-105Z";
/** A little open, so that the seams show. */
const resting = 0.1;
const view = { yaw: 32, pitch: 27 };
const drop: Matrix = [1, 0, 0, 1, 1.1, 1.7];

/** The sheet the model was cut from: paper with a hole, ruler and key. */
function useSheet(model: Model) {
  const language = useLocale();
  return useMemo(() => {
    void language;
    const page = model.layout.pages[0];
    const holes = page.placements.map(({ part, at }) => outlineOf(cutLine(model.net, part).map((point) => through(at, point)))).join("");
    return {
      page,
      sheet: `M0 0H${page.w}V${page.h}H0Z${holes}`,
      printed: pageMarks(model, 0, sheetWords(shapeName(model.design.shape))).filter((mark) => mark.kind !== "group"),
    };
  }, [model, language]);
}

export function Table() {
  useLocale();
  const { design, model, next, choose } = useHome();
  const { page, sheet, printed } = useSheet(model);
  const open = useTween(resting);
  const cell = useRef<HTMLDivElement>(null);
  const board = useRef<SVGSVGElement>(null);
  const room = useSize(cell);
  const size = useSize(board);
  const grip = useRef<{ x: number; y: number; from: number; far: number; moved: boolean } | null>(null);
  const touched = useRef(false);

  // The one movement on arrival: the model lies down in the hole it was cut from, and gets up again.
  useEffect(() => {
    if (calm()) return;
    const waits: ReturnType<typeof setTimeout>[] = [];
    const pause = (time: number) => new Promise((done) => waits.push(setTimeout(done, time)));
    void (async () => {
      await pause(900);
      if (touched.current || document.hidden || !(await open.to(1, 1900))) return;
      await pause(700);
      if (!touched.current) await open.to(resting, 1900);
    })();
    return () => waits.forEach(clearTimeout);
  }, [open.to]);

  // Another model gets up from its own sheet.
  const shape = nameOfShape(design.shape);
  const shown = useRef(shape);
  const now = open.value;
  useLayoutEffect(() => {
    if (shown.current === shape) return;
    shown.current = shape;
    touched.current = true;
    if (now > 0.5 || calm()) return;
    open.set(1);
    void open.to(resting, 1500);
  }, [shape, now, open]);

  // A shape with a front turns it to the reader.
  const front = design.shape.kind === "shape" ? shapeOf(design.shape.id)?.yaw : undefined;
  const scene = tableScene(model, { open: now, view, climb: true, turned: front === undefined ? undefined : view.yaw - front });
  const near = smooth(now);
  // Folded, the model fills the stage. Flat, the whole sheet has to fit.
  const unit = size ? Math.min(size.width / stage.w, size.height / stage.h) : 3.2;
  const flat = Math.min(1.2, ((room?.width ?? 760) * 0.96) / unit / page.w, ((room?.height ?? 640) * 0.96) / unit / page.h);
  const zoom = (1.02 + (flat - 1.02) * near).toFixed(4);
  const { ground } = scene;
  const table = compose(ground, [1, 0, 0, 1, page.w / 2, page.h / 2]);

  const place = (event: PointerEvent) => {
    const box = (cell.current ?? event.currentTarget).getBoundingClientRect();
    return Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
  };
  const start = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button) return;
    touched.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = { x: event.clientX, y: event.clientY, from: now, far: place(event), moved: false };
    open.set(now);
  };
  const pull = (event: PointerEvent<SVGSVGElement>) => {
    const held = grip.current;
    if (!held) return;
    if (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) < 5) return;
    held.moved = true;
    open.set(clamp(held.from + (place(event) - held.far) / ((room?.width ?? 600) * 0.42), 0, 1));
  };
  const settle = () => {
    const held = grip.current;
    grip.current = null;
    if (!held) return;
    // A press without a pull opens the model all the way, or closes it.
    if (!held.moved) void open.to(held.from > 0.5 ? resting : 1, 1300);
    else if (now > 0.86) void open.to(1, 200);
    else if (now < 0.14) void open.to(resting, 200);
  };
  const press = (event: KeyboardEvent) => {
    const rtl = document.documentElement.dir === "rtl" ? -1 : 1;
    const step = { ArrowRight: 0.08 * rtl, ArrowLeft: -0.08 * rtl, ArrowUp: 0.08, ArrowDown: -0.08, PageUp: 0.25, PageDown: -0.25 }[event.key];
    if (step === undefined && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    touched.current = true;
    if (step === undefined) void open.to(event.key === "End" ? 1 : 0, 1300);
    else void open.to(clamp(now + step, 0, 1), 160);
  };
  const percent = Math.round(now * 100);

  return (
    <section className="table" aria-labelledby="table-title">
      <div className="table-words">
        <h1 id="table-title">
          <span>Pull it flat,</span> <span>print it,</span> <span>fold it back.</span>
        </h1>
        <p>Turn a 3D shape into a sheet of paper you can cut, fold and glue. It all happens in your browser.</p>
        <a className="button button-main" href={workshopLink(design)}>
          Open this model in the workshop
        </a>
      </div>

      <div className="stage" ref={cell}>
        <svg ref={board} viewBox={`${-stage.w / 2} ${-stage.h / 2} ${stage.w} ${stage.h}`} style={{ "--near": near.toFixed(3) } as CSSProperties} aria-hidden="true" focusable="false" direction="ltr" onPointerDown={start} onPointerMove={pull} onPointerUp={settle} onPointerCancel={settle}>
          <g transform={`translate(0 ${(36 * (1 - near)).toFixed(2)}) scale(${zoom})`}>
            {scraps.map(([colour, x, y, angle]) => {
              const at = compose(table, compose([1, 0, 0, 1, x, y], turn(angle)));
              return (
                <g key={colour} className="scrap">
                  <path className="cast" d={scrap} transform={matrixText(compose(drop, at))} />
                  <path d={scrap} fill={`var(--${colour})`} transform={matrixText(at)} />
                </g>
              );
            })}
            <path className="cast" d={sheet} fillRule="evenodd" transform={matrixText(compose(drop, ground))} />
            <path d={sheet} fill="#fff" fillRule="evenodd" transform={matrixText(ground)} />
            <g transform={matrixText(ground)}>
              <Marks marks={printed} />
            </g>
            <path className="cast" d={oneShape(scene.cast)} />
            <Folded model={model} seen={scene.seen} depth={1 - smooth((near - 0.7) / 0.3)} />
          </g>
        </svg>
      </div>

      <div className="pull">
        <label htmlFor="pull">Pull the model apart</label>
        <input
          id="pull"
          type="range"
          min={0}
          max={100}
          step={1}
          value={percent}
          style={{ "--at": `${percent}%` } as CSSProperties}
          aria-valuetext={t("{count} % open", { count: percent })}
          onChange={(event) => {
            touched.current = true;
            open.set(Number(event.currentTarget.value) / 100);
          }}
          onKeyDown={press}
        />
      </div>

      <Models />
      <Ear design={design} next={next} onNext={() => choose(next)} />
    </section>
  );
}
