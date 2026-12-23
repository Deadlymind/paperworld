"use client";
import { type CSSProperties, useId } from "react";
import { t } from "@/i18n";
import { written } from "@/words";
import { NumberField } from "./NumberField";

type Props = {
  label: string;
  value: number;
  low: number;
  high: number;
  /** Of the slider. The number beside it can be typed finer. */
  step?: number;
  fine?: number;
  /** Millimetres are written out for people who hear the value. */
  unit?: "mm";
  /** What the number means, when the field beside the slider says it differently. */
  children?: React.ReactNode;
  onChange: (value: number) => void;
};

/** A slider with a number to type beside it. */
export function Slider({ label, value, low, high, step = 1, fine = step, unit, children, onChange }: Props) {
  const id = useId();
  const at = `${(Math.min(1, Math.max(0, (value - low) / (high - low || 1))) * 100).toFixed(2)}%`;
  return (
    <div className="slide">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={low} max={high} step={step} value={value} style={{ "--at": at } as CSSProperties} aria-valuetext={unit ? t("{length} mm", { length: written(value) }) : undefined} onChange={(event) => onChange(Number(event.currentTarget.value))} />
      {children ?? <NumberField label={label} value={value} low={low} high={high} step={fine} unit={unit} onChange={onChange} />}
    </div>
  );
}
