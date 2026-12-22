import { memo, useMemo } from "react";
import type { Model } from "@/engine/design";
import { stepMarks } from "@/engine/guide";
import { Marks } from "./Marks";

type Props = {
  model: Model;
  step: number;
  t: number;
  width?: number;
  height?: number;
  /** The share of the frame, from its upper left corner, in which the two edges stay. The rest of the model may reach further. */
  keep?: number;
  className?: string;
};

/** One step of the gluing guide. `t` runs from apart (0) to glued (1). */
export const StepPicture = memo(function StepPicture({ model, step, t, width = 120, height = 90, keep = 1, className }: Props) {
  const marks = useMemo(() => stepMarks(model, step, t, { w: width * keep, h: height * keep }), [model, step, t, width, height, keep]);
  return (
    <svg className={className} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false" direction="ltr">
      <Marks marks={marks} />
    </svg>
  );
});
