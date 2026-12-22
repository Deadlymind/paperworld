// What is pointed at and what is chosen, drawn on the model and on the sheets alike.
import { ink } from "@/engine/draw";
import { edgeMarks } from "@/engine/guide";
import type { Partners } from "@/engine/hit";
import { outlineOf } from "@/engine/patterns";
import type { Point } from "@/engine/vec";
import { Marks } from "@/paper/Marks";

export type Line = [Point, Point];
export type Marked = {
  lit: Partners | undefined;
  /** The face under the pointer, on the model or on a sheet. */
  pointed: number | null;
  selected: ReadonlySet<number>;
};

/** Pixels to a unit of the drawing: lit edges are 5 pixels wide, their numbers stand in circles of 24. */
const wide = 2.7;
const badge = 1.75;
/** Both partners of an edge, joined by a dashed line and marked with their number. `scale` is pixels per millimetre. */
export const LitEdges = ({ edges, number, scale }: { edges: readonly Line[]; number: number | null; scale: number }) => <Marks marks={edgeMarks(edges, number === null ? "" : String(number), scale / wide, badge)} />;

/** The same edge on the far side of the model. */
export function HiddenEdge({ edge: [a, b], scale }: { edge: Line; scale: number }) {
  const d = `M${a.join(" ")}L${b.join(" ")}`;
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke="#fff" strokeWidth={4.5 / scale} opacity={0.8} />
      <path d={d} stroke={ink} strokeWidth={2.2 / scale} strokeDasharray={`${6 / scale} ${5 / scale}`} />
    </g>
  );
}

/** Chosen faces wear a thick outline, the one under the pointer a thin one. */
export function Outlines({ shapes, scale, firm = false }: { shapes: readonly (readonly Point[])[]; scale: number; firm?: boolean }) {
  if (!shapes.length) return null;
  const d = shapes.map(outlineOf).join("");
  return (
    <g fill="none" strokeLinejoin="round">
      <path d={d} stroke="#fff" strokeWidth={(firm ? 7 : 4) / scale} />
      <path d={d} stroke={ink} strokeWidth={(firm ? 3.5 : 1.75) / scale} />
    </g>
  );
}
