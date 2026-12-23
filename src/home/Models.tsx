"use client";
import { memo, useMemo } from "react";
import type { Design } from "@/engine/design";
import type { ShapeRef } from "@/engine/solids";
import { Figure } from "@/paper/Figure";
import { useLocale } from "@/use-locale";
import { shapeName } from "@/words";
import { inRow, nameOfShape, tour, useHome } from "./state";

const Pick = memo(function Pick({ design, shape, name, chosen, onChoose }: { design: Design; shape: ShapeRef; /** In the language of the page. */ name: string; chosen: boolean; onChoose: (shape: ShapeRef) => void }) {
  const shown = useMemo(() => inRow(design, shape), [design, shape]);
  return (
    <li>
      <button type="button" aria-pressed={chosen} onClick={() => onChoose(shape)}>
        <Figure design={shown} />
        <span data-user-content>{name}</span>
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
        <Pick key={nameOfShape(shape)} design={design} shape={shape} name={shapeName(shape)} chosen={nameOfShape(shape) === nameOfShape(design.shape)} onChoose={choose} />
      ))}
    </ul>
  );
}
