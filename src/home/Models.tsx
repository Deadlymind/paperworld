"use client";
import { memo, useMemo } from "react";
import { type Design, withShape } from "@/engine/design";
import type { ShapeRef } from "@/engine/solids";
import { Figure } from "@/paper/Figure";
import { useLocale } from "@/use-locale";
import { shapeName } from "@/words";
import { nameOfShape, tour, useHome } from "./state";

const Pick = memo(function Pick({ design, shape, chosen, onChoose }: { design: Design; shape: ShapeRef; chosen: boolean; onChoose: (shape: ShapeRef) => void }) {
  const shown = useMemo<Design>(() => ({ ...withShape(design, shape), height: 90 }), [design, shape]);
  return (
    <li>
      <button type="button" aria-pressed={chosen} onClick={() => onChoose(shape)}>
        <Figure design={shown} />
        <span data-user-content>{shapeName(shape)}</span>
      </button>
    </li>
  );
});

/** The models at the edge of the table. Picking one puts it on the sheet. */
export function Models() {
  useLocale();
  const { design, choose } = useHome();
  return (
    <ul className="models" aria-label="Pick another model">
      {tour.map((shape) => (
        <Pick key={nameOfShape(shape)} design={design} shape={shape} chosen={nameOfShape(shape) === nameOfShape(design.shape)} onChoose={choose} />
      ))}
    </ul>
  );
}
