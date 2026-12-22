"use client";
import { MoveVertical } from "lucide-react";
import { useState } from "react";
import { limits, makingOf, type Model } from "@/engine/design";
import { lift } from "@/engine/fold";
import { type PaperName, paperNames } from "@/engine/sheets";
import { boxOf } from "@/engine/vec";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { Check } from "@/paper/Check";
import { Slider } from "@/paper/Slider";
import { useLocale } from "@/use-locale";
import { paperLabels } from "@/words";
import { findTallest } from "../slow";
import type { Work } from "../useWork";

/** Width and depth of the finished model in millimetres. */
function footprint({ net, standing }: Model): { width: number; depth: number } {
  const { w, h } = boxOf(net.faces.flatMap(({ id, poly }) => poly.map((point) => lift(standing[id], point)).map(([x, , z]) => [x, z])));
  return { width: Math.round(w), depth: Math.round(h) };
}

export function PaperPanel({ work, model }: { work: Work; model: Model }) {
  useLocale();
  const { design, change } = work;
  const { height, paper, split, lowInk } = design;
  const [low, high] = limits.height;
  const [searching, setSearching] = useState(false);
  const { width, depth } = footprint(model);

  const grow = async () => {
    setSearching(true);
    try {
      const tallest = await findTallest({ shape: design.shape, making: makingOf(design), low, high });
      if (tallest === undefined) toast(t("Even {length} mm tall this model needs more than one sheet.", { length: low }), { description: t("Choose larger paper, or a shape with fewer faces.") });
      else change((now) => (now.shape === design.shape && now.paper === paper && now.tab === design.tab ? { ...now, height: tallest } : now));
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="panel-scroll">
      <section className="group">
        <Slider label="Finished height" value={height} low={low} high={high} fine={0.5} unit="mm" onChange={(next) => change({ height: next }, "height")} />
        <p className="hint">{t("{width} mm wide and {depth} mm deep when it is finished.", { width, depth })}</p>
        <button type="button" className="quiet-button" disabled={searching || paper === "Full"} title={paper === "Full" ? "Full size always takes one sheet." : undefined} onClick={() => void grow()}>
          <MoveVertical size={18} strokeWidth={2} aria-hidden="true" />
          <span>{searching ? "Trying heights" : "As tall as one sheet allows"}</span>
        </button>
      </section>
      <section className="group">
        <fieldset className="choice">
          <legend>Paper</legend>
          {paperNames.map((name: PaperName) => (
            <label key={name}>
              <input type="radio" name="paper" value={name} checked={paper === name} onChange={() => change({ paper: name })} />
              <span>{paperLabels[name]}</span>
            </label>
          ))}
        </fieldset>
        {paper === "Full" ? <p className="hint">One sheet as large as the net, for a copy shop, a plotter or a cutting machine.</p> : null}
      </section>
      {paper === "Full" ? null : (
        <section className="group">
          <fieldset className="choice choice-lines">
            <legend>When it is larger than one sheet</legend>
            <label>
              <input type="radio" name="split" checked={split} onChange={() => change({ split: true })} />
              <span>Cut it into parts</span>
            </label>
            <label>
              <input type="radio" name="split" checked={!split} onChange={() => change({ split: false })} />
              <span>Tape sheets together</span>
            </label>
          </fieldset>
        </section>
      )}
      <section className="group">
        <Check label="Ink saver" hint="Prints only lines and numbers, for coloured paper or crayons." checked={lowInk} onChange={(next) => change({ lowInk: next })} />
      </section>
    </div>
  );
}
