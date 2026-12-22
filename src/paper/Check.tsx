"use client";
import { useId } from "react";

/** Something that is on or off, with a line that says what it changes. */
export function Check({ label, hint, checked, onChange }: { label: string; hint?: React.ReactNode; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <label className="check">
      <input type="checkbox" checked={checked} aria-describedby={hint ? id : undefined} onChange={(event) => onChange(event.currentTarget.checked)} />
      <span>
        <span className="check-label">{label}</span>
        {hint ? (
          <span className="hint" id={id}>
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}
