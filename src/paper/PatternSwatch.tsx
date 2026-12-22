import { memo, useMemo } from "react";
import { contrast, partner } from "@/engine/colour";
import { type PatternKind, patternOn } from "@/engine/patterns";
import type { Point } from "@/engine/vec";

const side = 22;
const square: Point[] = [[0, 0], [0, side], [side, side], [side, 0]];
const face = { id: 0, part: 0, poly: square, pieces: [square], fold: null };
/** Upright in front of the reader, centred on a globe behind it for the map. */
const front = { o: [-side / 2, side, side / 2] as [number, number, number], u: [1, 0, 0] as [number, number, number], d: [0, -1, 0] as [number, number, number] };

/** A small piece of paper with the real pattern on it. */
export const PatternSwatch = memo(function PatternSwatch({ kind, colour, on }: { kind: PatternKind; colour: string; /** Colour of the pattern itself. */ on?: string | null }) {
  const d = useMemo(() => patternOn(face, front, { kind, size: kind === "world" ? 1.9 : kind === "stripes" ? 5.5 : 7.3, colour: null }, kind === "world" ? side : side), [kind]);
  return (
    <svg className="swatch-pattern" viewBox={`0 0 ${side} ${side}`} aria-hidden="true" focusable="false">
      <rect width={side} height={side} fill={colour} />
      <path d={d} fill={on ?? (contrast(colour, "#ffffff") > 1.35 ? "#ffffff" : partner(colour))} />
    </svg>
  );
});
