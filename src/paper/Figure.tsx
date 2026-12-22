import { memo, useMemo } from "react";
import { build, type Design } from "@/engine/design";
import type { View } from "@/engine/scene";
import { shapeOf } from "@/engine/solids";
import { tableScene } from "@/engine/table";
import { boxOf } from "@/engine/vec";
import { Folded, oneShape } from "./Folded";

export const usualView = (design: Pick<Design, "shape">): View => ({ yaw: (design.shape.kind === "shape" ? shapeOf(design.shape.id)?.yaw : undefined) ?? 32, pitch: 24 });

type Props = {
  design: Design;
  view?: View;
  /** Show the shadow it casts. */
  shadow?: boolean;
  className?: string;
};

/** A finished model, standing in its shadow, as large as its frame allows. */
export const Figure = memo(function Figure({ design, view, shadow = true, className }: Props) {
  const { model, scene, frame } = useMemo(() => {
    const model = build(design);
    const scene = tableScene(model, { open: 0, view: view ?? usualView(design), climb: false, turned: 0 });
    const box = boxOf([...scene.seen.flatMap(({ shape }) => shape), ...(shadow ? scene.cast.flat() : [])]);
    const rim = Math.max(box.w, box.h) * 0.02;
    return { model, scene, frame: [box.x - rim, box.y - rim, box.w + rim * 2, box.h + rim * 2].map((value) => value.toFixed(1)).join(" ") };
  }, [design, view, shadow]);
  return (
    <svg className={className} viewBox={frame} aria-hidden="true" focusable="false">
      {shadow ? <path d={oneShape(scene.cast)} className="cast" /> : null}
      <Folded model={model} seen={scene.seen} />
    </svg>
  );
});
