"use client";
// One model runs through the whole page: what the visitor picks or colours in one section shows in all.
import { createContext, type ReactNode, useContext, useMemo, useState } from "react";
import { bodyOf, build, type Design, firstDesign, layoutOf, type Model, toCode, withShape } from "@/engine/design";
import type { Solid } from "@/engine/mesh";
import { tallestOnOne } from "@/engine/sheets";
import { type ShapeRef, solidFor } from "@/engine/solids";
import { standScene, usualView } from "@/engine/table";
import { SharedOutlines } from "@/paper/Outlines";

/** The models at the edge of the table, in the order of the folded corners. */
export const tour: readonly ShapeRef[] = [
  { kind: "shape", id: "globe" },
  { kind: "shape", id: "star" },
  { kind: "shape", id: "whale" },
  { kind: "shape", id: "crystal" },
  { kind: "shape", id: "heart" },
  { kind: "shape", id: "house" },
  { kind: "rock", seed: 4711, detail: 14 },
  { kind: "shape", id: "tree" },
  { kind: "shape", id: "diamond" },
  { kind: "shape", id: "pencil" },
  { kind: "shape", id: "dodecahedron" },
];
export const nameOfShape = (shape: ShapeRef): string => (shape.kind === "shape" ? shape.id : shape.kind);
const sameShape = (a: ShapeRef, b: ShapeRef): boolean => nameOfShape(a) === nameOfShape(b);

/** A model as it stands in a row with others, all of the same height. */
export const inRow = (design: Design, shape: ShapeRef): Design => ({ ...withShape(design, shape), height: 90, paper: "A4", split: true });
/** The patterns on the sides that the models in the row show. The shelf shows the same ones. */
const patternsInRow = (): string[] =>
  tour.flatMap((shape) => {
    const model = bodyOf(inRow(firstDesign, shape));
    return standScene(model, usualView(shape)).seen.flatMap(({ key }) => model.art[Number(key.slice(1))].pattern?.d ?? []);
  });

/** People pass these links on as well, and only this design can read them. */
export const workshopLink = (design: Design): string => `/editor/?look=new#m=${toCode(design) ?? ""}`;

const heights = new WeakMap<Solid, number>();
/** The same model, small enough for one sheet of A4. */
export function onOneSheet(design: Design): Design {
  const { shape, tab } = design;
  const one: Design = { ...design, paper: "A4", split: false };
  const solid = solidFor(shape);
  // Most models fit as they are, and the search for the right height takes a moment.
  if (!heights.has(solid) && layoutOf(one).pages.length === 1) return one;
  const tallest = heights.get(solid) ?? tallestOnOne(solid, { height: 0, tab, paper: "A4", split: false }, 30, 130) ?? 30;
  heights.set(solid, tallest);
  return { ...one, height: Math.min(design.height, tallest) };
}

type Home = {
  design: Design;
  /** On one sheet, as it lies on the table. */
  model: Model;
  next: ShapeRef;
  change: (part: Partial<Design>) => void;
  choose: (shape: ShapeRef) => void;
};
const Context = createContext<Home | null>(null);

export function HomeState({ children }: { children: ReactNode }) {
  const [design, setDesign] = useState<Design>(firstDesign);
  const value = useMemo<Home>(() => {
    const at = tour.findIndex((shape) => sameShape(shape, design.shape));
    return {
      design,
      model: build(onOneSheet(design)),
      next: tour[(at + 1) % tour.length],
      change: (part) => setDesign((now) => ({ ...now, ...part })),
      choose: (shape) => setDesign((now) => withShape(now, shape)),
    };
  }, [design]);
  return (
    <Context value={value}>
      <SharedOutlines live={() => value.model.art.flatMap(({ pattern }) => pattern?.d ?? [])} others={patternsInRow}>
        {children}
      </SharedOutlines>
    </Context>
  );
}

export function useHome(): Home {
  const home = useContext(Context);
  if (!home) throw new Error("useHome needs <HomeState> around it");
  return home;
}
