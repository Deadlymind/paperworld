"use client";
import { type CSSProperties, memo, type ReactNode, useMemo } from "react";
import type { Model } from "@/engine/design";
import { ink, pageMarks, type Words } from "@/engine/draw";
import { matrixText } from "@/engine/svg";
import type { Seam } from "@/engine/unfold";
import { asItCame, useKept } from "./kept";
import { Marks } from "./Marks";

type Printed = { model: Model; page: number; words: Words };
function Drawn({ model, page, words }: Printed) {
  const marks = useMemo(() => pageMarks(model, page, words), [model, page, words]);
  return (
    <g>
      <Marks marks={marks} />
    </g>
  );
}

/** One sheet of paper with everything that will be printed on it. */
export const SheetMarks = memo(function SheetMarks({ model, page, words }: Printed) {
  const kept = useKept(model, page, words);
  return kept ? <g {...asItCame} /> : <Drawn model={model} page={page} words={words} />;
});

/** Both edges of a seam, lit wherever they lie on this sheet. */
export function LitSeam({ model, page, seam, scale = 1 }: { model: Model; page: number; seam: Seam; scale?: number }) {
  return model.layout.pages[page].placements.map(({ part, at }) => (
    <g key={part} transform={matrixText(at)} fill="none" strokeLinecap="round">
      {seam.ends
        .filter((end) => model.net.faces[end.face].part === part)
        .map(({ face, side, a, b }) => (
          <g key={`${face}/${side}`}>
            <path d={`M${a.join(" ")}L${b.join(" ")}`} stroke={ink} strokeWidth={2.6 * scale} />
            <path d={`M${a.join(" ")}L${b.join(" ")}`} stroke="#fff" strokeWidth={1.4 * scale} />
          </g>
        ))}
    </g>
  ));
}

export function Sheet({ model, page = 0, words, className, style, children }: { model: Model; page?: number; words: Words; className?: string; style?: CSSProperties; children?: ReactNode }) {
  const { w, h } = model.layout.pages[page];
  return (
    <svg className={className} style={style} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false" direction="ltr">
      <rect width={w} height={h} fill="#fff" />
      <SheetMarks model={model} page={page} words={words} />
      {children}
    </svg>
  );
}
