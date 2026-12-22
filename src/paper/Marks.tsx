import { memo, useContext, useId } from "react";
import type { Mark } from "@/engine/draw";
import { matrixText } from "@/engine/svg";
import { Outlines } from "./Outlines";

/** Draws a list of marks. The same list becomes the PDF, the SVG file and the printed page. */
export const Marks = memo(function Marks({ marks }: { marks: readonly Mark[] }) {
  const id = useId();
  const shared = useContext(Outlines);
  return marks.map((mark, index) => {
    const key = `${mark.kind}${index}`;
    if (mark.kind === "path") {
      const once = mark.line ? undefined : shared.get(mark.d);
      if (once) return <use key={key} href={`#${once}`} fill={mark.fill} />;
      return (
        <path
          key={key}
          d={mark.d}
          fill={mark.fill ?? "none"}
          stroke={mark.line}
          strokeWidth={mark.line ? mark.width : undefined}
          strokeLinejoin={mark.line ? "round" : undefined}
          strokeLinecap={mark.line && !mark.dash ? "round" : undefined}
          strokeDasharray={mark.dash?.join(" ")}
        />
      );
    }
    if (mark.kind === "text")
      return (
        <text key={key} transform={matrixText(mark.at)} fontSize={mark.size} fill={mark.fill} textAnchor={mark.align}>
          {mark.text}
        </text>
      );
    const inner = (
      <g key={key} transform={matrixText(mark.at)}>
        <Marks marks={mark.marks} />
      </g>
    );
    if (!mark.clip) return inner;
    const { x, y, w, h } = mark.clip;
    return (
      <g key={key} clipPath={`url(#${id}${index})`}>
        <clipPath id={`${id}${index}`}>
          <rect x={x} y={y} width={w} height={h} />
        </clipPath>
        {inner}
      </g>
    );
  });
});
