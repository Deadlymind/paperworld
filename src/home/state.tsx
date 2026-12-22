"use client";
// One model runs through the whole page: what the visitor picks or colours in one section shows in all.
import { createContext, type ReactNode, useContext, useMemo, useState } from "react";
import { build, type Design, firstDesign, type Model, toCode, withShape } from "@/engine/design";
import { tallestOnOne } from "@/engine/sheets";
import { type ShapeRef, solidFor } from "@/engine/solids";

/** The solids whose shadows lie on the table, in the order of the folded corners. */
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

export const workshopLink = (design: Design): string => `/editor/#m=${toCode(design) ?? ""}`;

/** The same model, small enough for one sheet of A4. */
export function onOneSheet(design: Design): Design {
  const { tab } = design;
  const tallest = tallestOnOne(solidFor(design.shape), { height: 0, tab, paper: "A4", split: false }, 30, 130) ?? 30;
  return { ...design, paper: "A4", split: false, height: Math.min(design.height, tallest) };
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
  return <Context value={value}>{children}</Context>;
}

export function useHome(): Home {
  const home = useContext(Context);
  if (!home) throw new Error("useHome needs <HomeState> around it");
  return home;
}
