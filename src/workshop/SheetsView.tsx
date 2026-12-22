"use client";
// The sheets as they will be printed. Point at an edge and its partner lights up, here and on the model.
import { Minus, Plus } from "lucide-react";
import { memo, type PointerEvent, type ReactNode, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Model } from "@/engine/design";
import { type Found, onSheet, pagesWith } from "@/engine/hit";
import { guidePages, type Printed } from "@/engine/print";
import type { Page } from "@/engine/sheets";
import { clamp, type Point, through } from "@/engine/vec";
import { t } from "@/i18n";
import { Marks } from "@/paper/Marks";
import { useSize } from "@/paper/motion";
import { SheetMarks } from "@/paper/Sheet";
import { useLocale } from "@/use-locale";
import { guideWords, sheetWords, titleOf } from "@/words";
import type { Press } from "./Board";
import { type Line, LitEdges, type Marked, Outlines } from "./Lit";

const gap = 18;
const rim = 20;

/** Pixels per millimetre at which the sheets fill the view best. */
function fitOf(pages: readonly { w: number; h: number }[], { width, height }: { width: number; height: number }): number {
  const [w, h] = [Math.max(...pages.map((page) => page.w)), Math.max(...pages.map((page) => page.h))];
  let best = 0.5;
  let most = 0;
  for (let columns = 1; columns <= Math.min(4, pages.length); columns += 1) {
    const scale = Math.min((width - 2 * rim - gap * (columns - 1)) / (columns * w), (height - 2 * rim) / h);
    const rows = Math.max(1, Math.floor((height - 2 * rim + gap) / (h * scale + gap)));
    const paper = Math.min(pages.length, columns * rows) * scale * scale;
    if (paper > most * 1.15) [best, most] = [scale, paper];
  }
  return Math.max(0.2, best);
}

/** What is lit or chosen on one sheet, in its own millimetres. */
function overlayOn({ net }: Model, page: Page, { lit, pointed, selected }: Marked) {
  const placed = new Map(page.placements.map(({ part, at }) => [part, at]));
  const shapeOf = (id: number): Point[][] => {
    const at = placed.get(net.faces[id].part);
    return at ? [net.faces[id].poly.map((point) => through(at, point))] : [];
  };
  const edges = (lit?.ends ?? []).flatMap(({ face, a, b }): Line[] => {
    const at = placed.get(net.faces[face].part);
    return at ? [[through(at, a), through(at, b)]] : [];
  });
  return {
    // A fold is one line on the paper, though two faces meet there.
    edges: lit?.kind === "seam" ? edges : edges.slice(0, 1),
    chosen: [...selected].flatMap(shapeOf),
    pointed: pointed === null || selected.has(pointed) ? [] : shapeOf(pointed),
  };
}

type SheetProps = {
  size: { w: number; h: number };
  scale: number;
  label: string;
  onPoint?: (at: Point | null) => void;
  onPress?: (at: Point, press: Press) => void;
  children: ReactNode;
};
function Paper({ size: { w, h }, scale, label, onPoint, onPress, children }: SheetProps) {
  const placeOf = (event: PointerEvent<SVGSVGElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return [((event.clientX - box.left) / box.width) * w, ((event.clientY - box.top) / box.height) * h];
  };
  const pressed = useRef<{ x: number; y: number } | null>(null);
  return (
    <svg
      className="paper"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${w} ${h}`}
      width={(w * scale).toFixed(1)}
      height={(h * scale).toFixed(1)}
      direction="ltr"
      onPointerMove={(event) => {
        if (event.pointerType === "mouse") onPoint?.(placeOf(event));
      }}
      onPointerLeave={() => onPoint?.(null)}
      onPointerDown={(event) => {
        pressed.current = event.button ? null : { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={(event) => {
        const start = pressed.current;
        pressed.current = null;
        // A drag scrolls. Only a press in one place chooses something.
        if (!start || Math.abs(event.clientX - start.x) + Math.abs(event.clientY - start.y) > 8) return;
        onPress?.(placeOf(event), { more: event.shiftKey || event.ctrlKey || event.metaKey, touch: event.pointerType !== "mouse" });
      }}
    >
      <rect width={w} height={h} fill="#fff" />
      {children}
    </svg>
  );
}

const GuidePage = memo(function GuidePage({ page, scale, label }: { page: Printed; scale: number; label: string }) {
  return (
    <Paper size={page} scale={scale} label={label}>
      <Marks marks={page.marks} />
    </Paper>
  );
});

type Props = {
  model: Model;
  marked: Marked;
  onPoint: (found: Found | null) => void;
  onPress: (found: Found, press: Press) => void;
  /** Brings the sheet with this edge into view when it changes. */
  follow: number | null;
  children: ReactNode;
};

export function SheetsView({ model, marked, onPoint, onPress, follow, children }: Props) {
  const language = useLocale();
  const frame = useRef<HTMLDivElement>(null);
  const room = useSize(frame) ?? { width: 560, height: 560 };
  const [zoom, setZoom] = useState(1);
  const { pages } = model.layout;
  const title = titleOf(model.design);
  const words = useMemo(() => {
    void language;
    return sheetWords(title);
  }, [title, language]);
  const later = useDeferredValue(model);
  const guide = useMemo(() => {
    void language;
    return later.design.guide ? guidePages(later, guideWords(later)) : [];
  }, [later, language]);
  const scale = fitOf(pages, room) * zoom;

  // What lies in the middle stays there while the paper grows.
  const centre = useRef({ scale, x: 0.5, y: 0 });
  useLayoutEffect(() => {
    const box = frame.current;
    if (!box || centre.current.scale === scale) return;
    const by = scale / centre.current.scale;
    centre.current.scale = scale;
    box.scrollTo({ left: (box.scrollLeft + box.clientWidth / 2) * by - box.clientWidth / 2, top: (box.scrollTop + box.clientHeight / 2) * by - box.clientHeight / 2, behavior: "instant" });
  }, [scale]);
  const closer = (by: number) => setZoom((now) => clamp(now * by, 1, 8));
  useEffect(() => {
    const box = frame.current;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom((now) => clamp(now * 2 ** (-event.deltaY * (event.deltaMode ? 0.05 : 0.006)), 1, 8));
    };
    box?.addEventListener("wheel", wheel, { passive: false });
    return () => box?.removeEventListener("wheel", wheel);
  }, []);

  // The edge that is being glued, or was chosen on the model, comes into view.
  const { lit } = marked;
  useEffect(() => {
    const box = frame.current;
    if (!box || !lit || lit.edge !== follow) return;
    const sheet = box.querySelectorAll(".paper")[pagesWith(model, lit.ends[0])[0] ?? 0];
    if (!sheet) return;
    const [outer, inner] = [box.getBoundingClientRect(), sheet.getBoundingClientRect()];
    const [across, down] = [inner.left < outer.left - 1 || inner.right > outer.right + 1, inner.top < outer.top - 1 || inner.bottom > outer.bottom + 1];
    if (!across && !down) return;
    box.scrollTo({
      left: box.scrollLeft + (across ? (inner.left + inner.right - outer.left - outer.right) / 2 : 0),
      top: box.scrollTop + (down ? (inner.top + inner.bottom - outer.top - outer.bottom) / 2 : 0),
      behavior: "instant",
    });
  }, [follow, lit, model]);

  return (
    <>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys scroll it */}
      <div ref={frame} className="sheets" role="region" tabIndex={0} aria-label={t("The sheets to print")}>
        <div className="sheets-inner">
          {pages.map((page, index) => {
            const { edges, chosen, pointed } = overlayOn(model, page, marked);
            const reach = 8 / scale;
            return (
              <Paper
                key={`${index}/${page.w}`}
                size={page}
                scale={scale}
                label={words.sheet(index + 1, pages.length)}
                onPoint={(at) => onPoint(at ? onSheet(model, index, at, reach) : null)}
                onPress={(at, press) => onPress(onSheet(model, index, at, press.touch ? reach * 2 : reach), press)}
              >
                <SheetMarks model={model} page={index} words={words} />
                <Outlines shapes={chosen} scale={scale} firm />
                <Outlines shapes={pointed} scale={scale} />
                {lit && edges.length ? <LitEdges edges={edges} number={lit.number} scale={scale} /> : null}
              </Paper>
            );
          })}
          {guide.map((page, index) => (
            <GuidePage key={`guide${index}`} page={page} scale={scale} label={t("Page {number} of the gluing guide", { number: index + 1 })} />
          ))}
        </div>
      </div>
      <div className="stage-tools stage-tools-sheets">
        {children}
        <span className="tool-group">
          <button type="button" className="tool-button" aria-label="Make the sheets smaller" disabled={zoom <= 1} onClick={() => closer(1 / 1.5)}>
            <Minus size={20} strokeWidth={2} aria-hidden="true" />
          </button>
          <button type="button" className="tool-button" aria-label="Make the sheets larger" disabled={zoom >= 8} onClick={() => closer(1.5)}>
            <Plus size={20} strokeWidth={2} aria-hidden="true" />
          </button>
        </span>
      </div>
    </>
  );
}
