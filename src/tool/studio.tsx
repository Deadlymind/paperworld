"use client";
import { useState, useRef, useMemo, type ReactNode } from "react";
import {
  Box,
  FileDown,
  ImageDown,
  RotateCcw,
  FileCode,
  Scan,
  ZoomIn,
  ZoomOut,
  Move3d,
} from "lucide-react";
import { clamp, download } from "./util";
import { plural, rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { instructions, percentage } from "./copy";
import { net, project, savePrint, printSVG, renderPNG, faceAt, lines, type Face } from "./paper";

export function Studio({
  slug,
  title,
  tagline,
  label,
  faces,
  model,
  children,
  stageControls,
  note,
  size,
  setSize,
  fitControl,
  selected,
  select,
}: {
  slug: string;
  title: string;
  tagline: string;
  label: string;
  faces: Face[];
  model: Face[];
  children: ReactNode;
  stageControls?: ReactNode;
  note?: string;
  size: string;
  setSize: (size: string) => void;
  fitControl?: ReactNode;
  selected: number;
  select: (index: number) => void;
}) {
  const lang = useLocale();
  const [flat, setFlat] = useState(false),
    [yaw, setYaw] = useState(-32),
    [pitch, setPitch] = useState(23),
    [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [marks, setMarks] = useState(true),
    [lowInk, setLowInk] = useState(false);
  const [pan, setPan] = useState([0,0]);
  const start = useRef<[number, number, number, number, number] | null>(null);
  const paper = useMemo(() => net(faces, marks, size, lowInk), [faces, marks, size, lowInk]),
    sheets = paper.pages.size;
  // Keep width before height in both writing directions.
  const dimensions = paper.w + " × " + paper.h;
  const sizeText = t("{length} mm", {
    length: rtl() ? "\u2066" + dimensions + "\u2069" : dimensions,
  });
  const cut = instructions(
    lang,
    t("Cut along solid lines."),
    marks && t("Score along the dashed blue lines."),
  );
  const printScale = t("Print at 100% scale. Check the 20 mm mark.");
  const alignSheets = sheets > 1 && t("Trim to the grey borders, align by column and row, then tape together.");
  const rendered = project(model, yaw, pitch),
    drawing = flat ? paper.svg.replace("</g></svg>",
      `<polygon points="${lines(faces[selected].poly)}" fill="none" stroke="#008c82" stroke-width="0.9"/></g></svg>`) : rendered;
  function move(x: number, y: number) {
    const limit = Math.max(0, 43 * zoom - 40);
    setPan([clamp(x,-limit,limit),clamp(y,-limit,limit)]);
  }
  function reset() {
    setPitch(23);
    setYaw(-32);
    setZoom(1);
    setPan([0,0]);
  }
  async function run(format: string) {
    setBusy(true);
    setMessage("");
    try {
      if (format === "png") {
        await renderPNG(rendered, slug);
      } else {
        const info = {
          lang,
          rtl: rtl(),
          title: t("Cut pattern") + " · " + label,
          description: instructions(
            lang,
            format === "pdf" && printScale,
            format === "pdf" && alignSheets,
            cut,
            note,
          ),
          scale: t("{length} mm", { length: 20 }),
        };
        if (format === "pdf") await savePrint(paper, size, slug, info);
        else download(printSVG(paper.svg, info), slug + ".svg", "image/svg+xml");
      }
    } catch {
      setMessage("Couldn’t export the model. Try again or choose another format.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={slug}>
      <div className="intro">
        <div>
          <h1>{title}</h1>
          <p>{tagline}</p>
        </div>
        <div className="tools">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => run("png")}
          >
            <ImageDown />
            Mockup PNG
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => run("svg")}
          >
            <FileCode />
            SVG
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() => run("pdf")}
          >
            <FileDown />
            <span translate="no">{t(busy ? "Preparing…" : "Print PDF")}</span>
          </button>
        </div>
      </div>
      {message && (
        <p role="alert" className="message" translate="no">
          {t(message)}
        </p>
      )}
      <div className="deck">
        <div className="work">
          <div className="card">
            <div className="bar">
              <div className="panes">
                <button
                  type="button"
                  aria-pressed={!flat}
                  onClick={() => {
                    setFlat(false);
                    setZoom(1);
                    setPan([0,0]);
                  }}
                >
                  <Box />
                  3D preview
                </button>
                <button
                  type="button"
                  aria-pressed={flat}
                  onClick={() => {
                    setFlat(true);
                    setZoom(1);
                    setPan([0,0]);
                  }}
                >
                  <Scan />
                  Cut pattern
                </button>
              </div>
              <div className="tools">
                <button
                  type="button"
                  className="tool"
                  aria-label="Zoom out"
                  disabled={zoom <= 0.5}
                  onClick={() => {
                    setZoom((z) => Math.max(0.5, z - 0.25));
                    setPan([0,0]);
                  }}
                >
                  <ZoomOut />
                </button>
                <span className="code" translate="no">{percentage(lang, zoom)}</span>
                <button
                  type="button"
                  className="tool"
                  aria-label="Zoom in"
                  disabled={zoom >= 3}
                  onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                >
                  <ZoomIn />
                </button>
                <button
                  type="button"
                  className="tool"
                  aria-label="Reset camera"
                  onClick={reset}
                >
                  <RotateCcw />
                </button>
              </div>
            </div>
            <div className={"stage " + (flat ? "plan" : "")}>
              <svg
                tabIndex={0}
                role="img"
                data-preview=""
                aria-label={t(
                  flat
                    ? "Flattened printable pattern"
                    : "3D model. Drag or use arrows to rotate.",
                )}
                className="scene"
                style={flat ? { cursor: zoom > 1 ? "grab" : "pointer", touchAction: zoom > 1 ? "none" : "auto" } : undefined}
                onKeyDown={(e) => {
                  if (!e.key.startsWith("Arrow") || (flat && zoom <= 1)) return;
                  e.preventDefault();
                  if (flat) {
                    move(pan[0] + (e.key === "ArrowLeft" ? 5 : e.key === "ArrowRight" ? -5 : 0),
                      pan[1] + (e.key === "ArrowUp" ? 5 : e.key === "ArrowDown" ? -5 : 0));
                    return;
                  }
                  if (["ArrowRight", "ArrowLeft"].includes(e.key))
                    setYaw((y) => y + (e.key === "ArrowRight" ? 10 : -10));
                  else
                    setPitch((p) =>
                      clamp(p + (e.key === "ArrowUp" ? 10 : -10), -89, 89),
                    );
                }}
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0 || start.current) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  start.current = [e.clientX, e.clientY, flat ? pan[0] : yaw, flat ? pan[1] : pitch, e.pointerId];
                }}
                onPointerUp={(e) => {
                  if (!start.current || start.current[4] !== e.pointerId) return;
                  const [sx, sy] = start.current;
                  start.current = null;
                  if (!flat || Math.hypot(e.clientX-sx, e.clientY-sy) > 5) return;
                  const box = e.currentTarget.getBoundingClientRect();
                  const scale = Math.min(box.width / paper.w, box.height / paper.h) * 0.86 * zoom;
                  const x = paper.x + paper.w/2 + (e.clientX - box.left - box.width*(0.5 + pan[0]/100))/scale;
                  const y = paper.y + paper.h/2 + (e.clientY - box.top - box.height*(0.5 + pan[1]/100))/scale;
                  const id = faceAt(faces, paper.angle, x, y);
                  if (id >= 0) select(id);
                }}
                onPointerMove={(e) => {
                  if (
                    !start.current ||
                    start.current[4] !== e.pointerId ||
                    !e.currentTarget.hasPointerCapture(e.pointerId)
                  )
                    return;
                  const [x, y, a, b] = start.current;
                  if (flat) {
                    if (zoom > 1) move(a + (e.clientX-x)*100/e.currentTarget.clientWidth,
                      b + (e.clientY-y)*100/e.currentTarget.clientHeight);
                    return;
                  }
                  setYaw(a + (e.clientX - x) * 0.55);
                  setPitch(clamp(b + (e.clientY - y) * 0.48, -89, 89));
                }}
                onPointerCancel={(e) => {
                  if (start.current?.[4] === e.pointerId) start.current = null;
                }}
                onLostPointerCapture={(e) => {
                  if (start.current?.[4] === e.pointerId) start.current = null;
                }}
              >
                <image
                  x={50 - 43 * zoom + pan[0] + "%"}
                  y={50 - 43 * zoom + pan[1] + "%"}
                  width={86 * zoom + "%"}
                  height={86 * zoom + "%"}
                  preserveAspectRatio="xMidYMid meet"
                  href={
                    "data:image/svg+xml;charset=utf-8," +
                    encodeURIComponent(drawing)
                  }
                />
              </svg>
              <span className="stage-label" translate="no">{label}</span>
              {flat ? (
                <span className="drag" translate="no">
                  {t("Face {number}", { number: selected + 1 })} · {t(zoom > 1 ? "Drag to pan" : "Tap a face to select")}
                </span>
              ) : (
                <span className="drag" translate="no">
                  <Move3d size={16} /> {t("Drag to rotate")}
                </span>
              )}
            </div>
            {flat ? (
              <div className="bar">
                <a className="subtle edit-face" href="#face-editor" translate="no">
                  {t("Edit face {number}", { number: selected + 1 })}
                </a>
                <span className="hint" translate="no">
                  {t(marks
                    ? "Score dashed lines before folding"
                    : "Fold lines hidden")}
                </span>
                <span className="code" translate="no">
                  {sizeText}
                </span>
              </div>
            ) : (
              stageControls
            )}
          </div>
          <div className="card printopts">
            <div className="bar">
              <div>
                <h2>Print setup</h2>
                <p className="hint" translate="no">
                  {plural(sheets, "{count} sheet", "{count} sheets")} · {t("{size} pattern", { size: sizeText })}
                </p>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={marks}
                  onChange={(e) => setMarks(e.target.checked)}
                />
                Fold lines
              </label>
              <label className="check">
                <input type="checkbox" checked={lowInk} onChange={(e) => setLowInk(e.target.checked)} />
                Ink saver
              </label>
              <div className="panes">
                {[
                  ["a4", "A4"],
                  ["letter", "US Letter"],
                  ["custom", "Full size"],
                ].map(([v, l]) => (
                  <button
                    type="button"
                    key={v}
                    aria-pressed={size === v}
                    translate="no"
                    onClick={() => setSize(v)}
                  >
                    {t(l)}
                  </button>
                ))}
              </div>
              {sheets > 1 && fitControl}
            </div>
            <p className="hint" translate="no">
              {instructions(
                lang,
                printScale,
                lowInk && t("SVG and PDF omit colour fills."),
                alignSheets,
                cut,
                note,
              )}
            </p>
          </div>
        </div>
        <div className="card controls">{children}</div>
      </div>
    </section>
  );
}
