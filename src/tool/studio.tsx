"use client";
import { useState, useRef, type ReactNode } from "react";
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
import { net, project, tiles, savePrint, renderPNG, type Face } from "./paper";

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
}) {
  const [flat, setFlat] = useState(false),
    [yaw, setYaw] = useState(-32),
    [pitch, setPitch] = useState(23),
    [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [marks, setMarks] = useState(true),
    [size, setSize] = useState("a4");
  const start = useRef<[number, number, number, number] | null>(null);
  const paper = net(faces, marks),
    { rows, cols } = tiles(paper.w, paper.h, size);
  const rendered = project(model, yaw, pitch),
    drawing = flat ? paper.svg : rendered;
  function reset() {
    setPitch(23);
    setYaw(-32);
    setZoom(1);
  }
  async function run(format: string) {
    setBusy(true);
    setMessage("");
    try {
      if (format === "pdf") await savePrint(paper, size, slug);
      else if (format === "png") await renderPNG(rendered, slug);
      else download(paper.svg, slug + ".svg", "image/svg+xml");
    } catch {
      setMessage(
        "Couldn’t render this design. Try smaller dimensions or an image with fewer pixels.",
      );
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
            {busy ? "Preparing…" : "Print PDF"}
          </button>
        </div>
      </div>
      {message && (
        <p role="alert" className="message">
          {message}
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
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                >
                  <ZoomOut />
                </button>
                <span className="code">{Math.round(zoom * 100)}%</span>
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
                aria-label={
                  flat
                    ? "Flattened printable pattern"
                    : "3D model. Drag or use arrows to rotate."
                }
                className="scene"
                onKeyDown={(e) => {
                  if (flat || !e.key.startsWith("Arrow")) return;
                  e.preventDefault();
                  if (["ArrowRight", "ArrowLeft"].includes(e.key))
                    setYaw((y) => y + (e.key === "ArrowRight" ? 10 : -10));
                  else
                    setPitch((p) =>
                      clamp(p + (e.key === "ArrowUp" ? 10 : -10), -89, 89),
                    );
                }}
                onPointerDown={(e) => {
                  if (flat) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  start.current = [e.clientX, e.clientY, yaw, pitch];
                }}
                onPointerMove={(e) => {
                  if (
                    !start.current ||
                    !e.currentTarget.hasPointerCapture(e.pointerId)
                  )
                    return;
                  const [x, y, a, b] = start.current;
                  setYaw(a + (e.clientX - x) * 0.55);
                  setPitch(clamp(b + (e.clientY - y) * 0.48, -89, 89));
                }}
                onLostPointerCapture={() => {
                  start.current = null;
                }}
              >
                <image
                  x={50 - 43 * zoom + "%"}
                  y={50 - 43 * zoom + "%"}
                  width={86 * zoom + "%"}
                  height={86 * zoom + "%"}
                  preserveAspectRatio="xMidYMid meet"
                  href={
                    "data:image/svg+xml;charset=utf-8," +
                    encodeURIComponent(drawing)
                  }
                />
              </svg>
              <span className="stage-label">{label}</span>
              {!flat && (
                <span className="drag">
                  <Move3d size={16} /> Drag to rotate
                </span>
              )}
            </div>
            {flat ? (
              <div className="bar">
                <b>Cut solid lines</b>
                <span className="hint">
                  {marks
                    ? "Score dashed lines before folding"
                    : "Fold lines hidden"}
                </span>
                <span className="code">
                  {paper.w} × {paper.h} mm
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
                <p className="hint">
                  {cols * rows} {cols * rows === 1 ? "sheet" : "sheets"} ·{" "}
                  {paper.w} × {paper.h} mm pattern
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
                    onClick={() => setSize(v)}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <p className="hint">
              Print at 100% scale. Check the 20 mm mark.{" "}
              {cols * rows > 1 &&
                "Trim to the grey borders, align by column and row, then tape together. "}
              {note}
            </p>
          </div>
        </div>
        <div className="card controls">{children}</div>
      </div>
    </section>
  );
}
