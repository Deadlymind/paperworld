import { memo, useMemo } from "react";
import type { Model } from "@/engine/design";
import { stepMarks } from "@/engine/guide";
import { Marks } from "./Marks";

/** One step of the gluing guide. `t` runs from apart (0) to glued (1). */
export const StepPicture = memo(function StepPicture({ model, step, t, width = 120, height = 90, className }: { model: Model; step: number; t: number; width?: number; height?: number; className?: string }) {
  const marks = useMemo(() => stepMarks(model, step, t, { w: width, h: height }), [model, step, t, width, height]);
  return (
    <svg className={className} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false" direction="ltr">
      <Marks marks={marks} />
    </svg>
  );
});
