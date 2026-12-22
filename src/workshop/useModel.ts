"use client";
import { useEffect, useRef, useState } from "react";
import { build, type Design, isLaidOut, keepLayout, makingOf, type Model } from "@/engine/design";
import { findLayout } from "./slow";

/** Works out the sheets for a design, wherever there is time for it. */
export async function modelOf(design: Design): Promise<Model> {
  if (!isLaidOut(design)) keepLayout(design, await findLayout({ shape: design.shape, making: makingOf(design) }));
  return build(design);
}

/**
 * The model for a design. New colours are there at once. New sizes and shapes are
 * laid out in the worker, and until they arrive the last model stays, marked as busy.
 */
export function useModel(design: Design): { model: Model; busy: boolean } {
  const ready = isLaidOut(design);
  const [model, setModel] = useState<Model>(() => build(design));
  const [, wake] = useState(0);
  const wanted = useRef<Design | null>(null);
  const working = useRef(false);

  let now = model;
  if (ready && model.design !== design) {
    now = build(design);
    setModel(now);
  }

  useEffect(() => {
    wanted.current = ready ? null : design;
    if (ready || working.current) return;
    // One question at a time: while a slider moves, only the newest one waits.
    const work = async () => {
      working.current = true;
      while (wanted.current) {
        const next = wanted.current;
        wanted.current = null;
        try {
          const made = await modelOf(next);
          // While a slider moves, the sheets follow as fast as they can be made.
          if (wanted.current) setModel(made);
          else wake((count) => count + 1);
        } catch {
          wake((count) => count + 1);
        }
      }
      working.current = false;
    };
    void work();
  }, [design, ready]);

  return { model: now, busy: !ready };
}
