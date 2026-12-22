"use client";
import { memo, useMemo } from "react";
import { bodyOf, type Design } from "@/engine/design";
import type { View } from "@/engine/scene";
import { standScene, usualView } from "@/engine/table";
import { boxOf } from "@/engine/vec";
import { Folded, oneShape } from "./Folded";
import { asItCame, useKept } from "./kept";

type Props = {
  design: Design;
  view?: View;
  /** Show the shadow it casts. */
  shadow?: boolean;
  className?: string;
};

function Drawn({ design, view, shadow, className }: Props) {
  const { model, scene, frame } = useMemo(() => {
    const model = bodyOf(design);
    const scene = standScene(model, view ?? usualView(design.shape));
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
}

/** A finished model, standing in its shadow, as large as its frame allows. */
export const Figure = memo(function Figure({ shadow = true, ...props }: Props) {
  const kept = useKept(props.design, props.view, shadow);
  return kept ? <svg className={props.className} aria-hidden="true" {...asItCame} /> : <Drawn {...props} shadow={shadow} />;
});
