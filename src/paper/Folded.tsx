import type { SVGProps } from "react";
import { tone } from "@/engine/colour";
import type { Model } from "@/engine/design";
import { ink, needsLine } from "@/engine/draw";
import { atan2, far } from "@/engine/exact";
import { outlineOf } from "@/engine/patterns";
import type { Seen } from "@/engine/scene";
import { matrixText } from "@/engine/svg";

/** Outlines that turn the same way fill as one shape, so overlapping shadows do not add up. */
export const oneShape = (outlines: Parameters<typeof outlineOf>[0][]): string => outlines.map(outlineOf).join("");

type Props = {
  model: Model;
  seen: readonly Seen[];
  /** 1 is full light and shade, 0 is flat colour as it is printed. */
  depth?: number;
  /** Props for the face with this number, such as pointer handlers. */
  faceProps?: (face: number) => SVGProps<SVGGElement>;
};

/** Folded or half open paper: coloured outside, white inside, numbered tabs. */
export function Folded({ model, seen, depth = 1, faceProps }: Props) {
  return seen.map(({ key, shape, matrix, front, shade }) => {
    const id = Number(key.slice(1));
    const dark = shade * depth;
    if (key[0] === "t") {
      const { tab, number } = model.net.seams[id];
      if (!tab) return null;
      const fill = tone("#ffffff", dark * 0.7);
      const [a, m, n, b] = tab.poly;
      const [x, y] = [(a[0] + m[0] + n[0] + b[0]) / 4, (a[1] + m[1] + n[1] + b[1]) / 4];
      const size = Math.min(3, far(m[0] - a[0], m[1] - a[1]) * 0.55);
      let angle = (atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
      if (angle > 90 || angle <= -90) angle += 180;
      return (
        <g key={key}>
          <path d={outlineOf(shape)} fill={fill} stroke={ink} strokeWidth={0.22} strokeLinejoin="round" />
          {front && model.design.numbers && size > 0.9 ? (
            <g transform={matrixText(matrix)}>
              <text transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${angle.toFixed(2)})`} y={(size * 0.36).toFixed(2)} fontSize={size.toFixed(2)} fill={ink} textAnchor="middle" textDecoration={needsLine(number) ? "underline" : undefined}>
                {number}
              </text>
            </g>
          ) : null}
        </g>
      );
    }
    const art = model.art[id];
    const fill = tone(front ? art.fill : "#ffffff", dark);
    return (
      <g key={key} {...faceProps?.(id)}>
        <path d={outlineOf(shape)} fill={fill} stroke={fill} strokeWidth={0.3} strokeLinejoin="round" />
        {front && (art.pattern || art.label) ? (
          <g transform={matrixText(matrix)}>
            {art.pattern ? <path d={art.pattern.d} fill={tone(art.pattern.colour, dark * 0.8)} /> : null}
            {art.label ? (
              <text transform={matrixText(art.label.at)} y={(art.label.size * 0.35).toFixed(2)} fontSize={art.label.size.toFixed(2)} fill={art.ink} textAnchor="middle">
                {art.label.text}
              </text>
            ) : null}
          </g>
        ) : null}
      </g>
    );
  });
}
