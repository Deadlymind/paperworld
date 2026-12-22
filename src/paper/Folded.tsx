import type { Body } from "@/engine/design";
import { outlineOf } from "@/engine/patterns";
import { sceneMarks } from "@/engine/picture";
import type { Seen } from "@/engine/scene";
import { Marks } from "./Marks";

/** Outlines that turn the same way fill as one shape, so overlapping shadows do not add up. */
export const oneShape = (outlines: Parameters<typeof outlineOf>[0][]): string => outlines.map(outlineOf).join("");

/** Folded or half open paper: coloured outside, white inside, numbered tabs. `depth` 1 is full light and shade, 0 is flat colour. */
export function Folded({ model, seen, depth = 1 }: { model: Body; seen: readonly Seen[]; depth?: number }) {
  return <Marks marks={sceneMarks(model, seen, { depth, numbers: model.design.numbers })} />;
}
