"use client";
import { useState } from "react";
import { clamp } from "@/engine/vec";

type Props = { label: string; value: number; low: number; high: number; step?: number; unit?: string; className?: string; onChange: (value: number) => void };

/** A number that can be typed freely and is put in order when the field is left. */
export function NumberField({ label, value, low, high, step = 1, unit, className = "", onChange }: Props) {
  const [text, setText] = useState<string | null>(null);
  const finish = () => {
    setText(null);
    const typed = Number((text ?? "").replace(",", "."));
    if (text?.trim() && Number.isFinite(typed)) onChange(clamp(Math.round(typed / step) * step, low, high));
  };
  return (
    <span className={`number-field ${className}`}>
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        min={low}
        max={high}
        step={step}
        value={text ?? String(value)}
        onChange={(event) => {
          const typed = event.currentTarget.value;
          setText(typed);
          const number = Number(typed);
          // Half-typed numbers wait: "1" on the way to "120" would shrink the model for a moment.
          if (typed.trim() && number >= low && number <= high) onChange(number);
        }}
        onBlur={finish}
        onKeyDown={(event) => {
          if (event.key === "Enter") finish();
        }}
      />
      {unit ? <span aria-hidden="true">{unit}</span> : null}
    </span>
  );
}
