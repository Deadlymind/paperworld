"use client";
import { useMemo } from "react";
import { type Design, withShape } from "@/engine/design";
import type { ShapeRef } from "@/engine/solids";
import { t } from "@/i18n";
import { Figure } from "@/paper/Figure";
import { useLocale } from "@/use-locale";
import { shapeName } from "@/words";

/** The folded corner of a sheet. Lifting it shows the next model, pressing it turns to that one. */
export function Ear({ design, next, onNext }: { design: Design; next: ShapeRef; onNext: () => void }) {
  useLocale();
  const shown = useMemo(() => withShape(design, next), [design, next]);
  return (
    <button type="button" className="ear" onClick={onNext}>
      <span className="ear-word">{t("Next: {name}", { name: shapeName(next) })}</span>
      <span className="ear-corner" aria-hidden="true">
        <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <path className="ear-under" d="M100 0V100H0Z" />
          <path className="ear-back" d="M100 0L0 100V0Z" />
          <path className="ear-crease" d="M100 0L0 100" />
        </svg>
        <Figure design={shown} shadow={false} />
      </span>
    </button>
  );
}
