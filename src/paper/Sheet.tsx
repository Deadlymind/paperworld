import { memo, type ReactNode, useMemo } from "react";
import type { Model } from "@/engine/design";
import { ink, pageMarks, type Words } from "@/engine/draw";
import { matrixText } from "@/engine/svg";
import type { Seam } from "@/engine/unfold";
import { Marks } from "./Marks";

/** One sheet of paper with everything that will be printed on it. */
export const SheetMarks = memo(function SheetMarks({ model, page, words }: { model: Model; page: number; words: Words }) {
  const marks = useMemo(() => pageMarks(model, page, words), [model, page, words]);
  return <Marks marks={marks} />;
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

export function Sheet({ model, page = 0, words, className, children }: { model: Model; page?: number; words: Words; className?: string; children?: ReactNode }) {
  const { w, h } = model.layout.pages[page];
  return (
    <svg className={className} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false" direction="ltr">
      <rect width={w} height={h} fill="#fff" />
      <SheetMarks model={model} page={page} words={words} />
      {children}
    </svg>
  );
}
