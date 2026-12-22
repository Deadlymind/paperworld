"use client";
import { type PointerEvent, useEffect, useMemo, useRef } from "react";
import { cutLine, pageMarks } from "@/engine/draw";
import { outlineOf } from "@/engine/patterns";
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
import { Shadows } from "./Shadows";
import { useHome, workshopLink } from "./state";

/** Width and height of the stage in the units of its drawing. */
const stage = { w: 220, h: 200 };
/** Other sheets lying around: colour, place of the middle in millimetres, angle. */
const scraps: readonly [string, number, number, number][] = [
  ["var(--sun)", -70, -292, 14],
  ["var(--tomato)", 262, 196, -22],
  ["var(--leaf)", -96, 286, 9],
];
const scrap = "M-105 -148.5H105V148.5H-105Z";
const resting = 0.1;
const view = { yaw: 32, pitch: 27 };
const drop: Matrix = [1, 0, 0, 1, 1.1, 1.7];

export function Table() {
  const language = useLocale();
  const { design, model, next, choose } = useHome();
  const open = useTween(resting);
  const board = useRef<SVGSVGElement>(null);
  const size = useSize(board);
  const grip = useRef<{ x: number; y: number; from: number; far: number; moved: boolean } | null>(null);
  const touched = useRef(false);
  const page = model.layout.pages[0];

  // The one movement on arrival: the model takes a breath, which shows that it opens.
  useEffect(() => {
    if (calm()) return;
    const timer = setTimeout(async () => {
      if (touched.current || document.hidden) return;
      if (await open.to(0.36, 900)) await open.to(resting, 1000);
    }, 700);
    return () => clearTimeout(timer);
  }, [open.to]);

  const scene = tableScene(model, { open: open.value, view, climb: true });
  const near = smooth(open.value);
  // Folded, the model fills the stage. Flat, the whole sheet has to fit beside the headline.
  const unit = size ? size.width / stage.w : 3.4;
  const free = size && typeof window !== "undefined" ? Math.min(window.innerWidth * (window.innerWidth > 860 ? 0.58 : 0.94), size.width * 1.2) / unit : 236;
  const flat = Math.min(0.98, free / page.w, (stage.h * 1.02) / page.h);
  const zoom = 1.02 ** (1 - near) * flat ** near;
  const { ground } = scene;
  const table = compose(ground, [1, 0, 0, 1, page.w / 2, page.h / 2]);

  const { holes, printed } = useMemo(() => {
    void language;
    return {
      holes: page.placements.map(({ part, at }) => outlineOf(cutLine(model.net, part).map((point) => through(at, point)))).join(""),
      printed: pageMarks(model, 0, sheetWords(shapeName(model.design.shape))).filter((mark) => mark.kind !== "group"),
    };
  }, [model, page, language]);
  const sheet = `M0 0H${page.w}V${page.h}H0Z${holes}`;

  const place = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
  };
  const start = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button) return;
    touched.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = { x: event.clientX, y: event.clientY, from: open.value, far: place(event), moved: false };
    open.set(open.value);
  };
  const pull = (event: PointerEvent<SVGSVGElement>) => {
    const held = grip.current;
    if (!held) return;
    if (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) < 5) return;
    held.moved = true;
    const reach = (size?.width ?? 600) * 0.4;
    open.set(clamp(held.from + (place(event) - held.far) / reach, 0, 1));
  };
  const settle = () => {
    const held = grip.current;
    grip.current = null;
    if (!held) return;
    // A press without a pull opens the model all the way, or closes it.
    if (!held.moved) void open.to(held.from > 0.5 ? resting : 1, 1100);
    else if (open.value > 0.86) void open.to(1, 200);
    else if (open.value < 0.14) void open.to(resting, 200);
  };
  const slide = (value: number, moving = false) => {
    touched.current = true;
    if (moving) void open.to(clamp(value, 0, 1), 180);
    else open.set(clamp(value, 0, 1));
  };
  const percent = Math.round(open.value * 100);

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

      <div className="stage">
        <svg ref={board} className="stage-board" viewBox={`${-stage.w / 2} ${-stage.h / 2} ${stage.w} ${stage.h}`} aria-hidden="true" focusable="false" direction="ltr" onPointerDown={start} onPointerMove={pull} onPointerUp={settle} onPointerCancel={settle}>
          <g transform={`translate(0 ${(38 * (1 - near)).toFixed(2)}) scale(${zoom.toFixed(4)})`}>
            {scraps.map(([colour, x, y, angle]) => {
              const at = compose(table, compose([1, 0, 0, 1, x, y], turn(angle)));
              return (
                <g key={colour}>
                  <path className="cast" d={scrap} transform={matrixText(compose(drop, at))} />
                  <path d={scrap} fill={colour} transform={matrixText(at)} />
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
        <div className="stage-slider">
          <label htmlFor="unfold">Pull the model apart</label>
          <input
            id="unfold"
            type="range"
            min={0}
            max={100}
            step={1}
            value={percent}
            style={{ "--at": `${percent}%` } as React.CSSProperties}
            aria-valuetext={t("{count} % open", { count: percent })}
            onChange={(event) => slide(Number(event.currentTarget.value) / 100)}
            onKeyDown={(event) => {
              const rtl = document.documentElement.dir === "rtl" ? -1 : 1;
              const step = { ArrowRight: 0.07 * rtl, ArrowLeft: -0.07 * rtl, ArrowUp: 0.07, ArrowDown: -0.07, PageUp: 0.25, PageDown: -0.25 }[event.key];
              if (step === undefined && event.key !== "Home" && event.key !== "End") return;
              event.preventDefault();
              if (step === undefined) void open.to(event.key === "End" ? 1 : 0, 900);
              else slide(open.value + step, true);
            }}
          />
        </div>
      </div>

      <Shadows />
      <Ear design={design} next={next} onNext={() => choose(next)} />
    </section>
  );
}
