"use client";
// The index tabs, and the sheet of paper that belongs to each.
import { type KeyboardEvent, useDeferredValue, useId, useRef } from "react";
import type { Model } from "@/engine/design";
import type { Work } from "../useWork";
import { ColourPanel } from "./ColourPanel";
import { GluePanel } from "./GluePanel";
import { PaperPanel } from "./PaperPanel";
import { ShapePanel } from "./ShapePanel";

export const panels = [
  { id: "shape", title: "Shape" },
  { id: "colour", title: "Colour" },
  { id: "paper", title: "Paper" },
  { id: "gluing", title: "Gluing" },
] as const;
export type PanelId = (typeof panels)[number]["id"];

type Props = {
  work: Work;
  model: Model;
  panel: PanelId;
  onPanel: (panel: PanelId) => void;
  /** On a small screen the sheet can be put away, so that the model has more room. */
  folded: boolean;
  onFold: (folded: boolean) => void;
  selected: ReadonlySet<number>;
  onSelect: (faces: readonly number[]) => void;
  at: number;
  onStep: (at: number) => void;
  onPick: () => void;
};

export function Panels({ work, model, panel, onPanel, folded, onFold, selected, onSelect, at, onStep, onPick }: Props) {
  const id = useId();
  const tabs = useRef<HTMLDivElement>(null);
  // The tab answers at once, the sheet below may take a moment.
  const shown = useDeferredValue(panel);
  const press = (event: KeyboardEvent) => {
    const now = panels.findIndex((one) => one.id === panel);
    const way = document.documentElement.dir === "rtl" ? -1 : 1;
    const next = { ArrowRight: now + way, ArrowLeft: now - way, Home: 0, End: panels.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const to = (next + panels.length) % panels.length;
    onPanel(panels[to].id);
    tabs.current?.querySelectorAll<HTMLElement>("[role=tab]")[to].focus();
  };
  return (
    <section className="panel" data-panel={panel} data-folded={folded || undefined} aria-label="Settings of the model">
      <div ref={tabs} role="tablist" className="panel-tabs" aria-label="Settings of the model" onKeyDown={press}>
        {panels.map((one) => (
          <button
            key={one.id}
            type="button"
            role="tab"
            id={`${id}${one.id}`}
            aria-selected={panel === one.id}
            aria-controls={`${id}sheet`}
            tabIndex={panel === one.id ? 0 : -1}
            data-tab={one.id}
            onClick={() => {
              onFold(panel === one.id && !folded);
              onPanel(one.id);
            }}
          >
            <span>{one.title}</span>
          </button>
        ))}
      </div>
      <div className="panel-sheet" role="tabpanel" id={`${id}sheet`} aria-labelledby={`${id}${panel}`}>
        {shown === "shape" ? <ShapePanel work={work} onPick={onPick} /> : null}
        {shown === "colour" ? <ColourPanel work={work} model={model} selected={selected} onSelect={onSelect} /> : null}
        {shown === "paper" ? <PaperPanel work={work} model={model} /> : null}
        {shown === "gluing" ? <GluePanel work={work} model={model} at={at} onStep={onStep} /> : null}
      </div>
    </section>
  );
}
