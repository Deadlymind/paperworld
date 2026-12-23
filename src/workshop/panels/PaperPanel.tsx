"use client";
import { MoveVertical } from "lucide-react";
import { useState } from "react";
import { limits, makingOf, type Model } from "@/engine/design";
import { type PaperName, paperNames } from "@/engine/sheets";
import { solidFor } from "@/engine/solids";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { Check } from "@/paper/Check";
import { Slider } from "@/paper/Slider";
import { useLocale } from "@/use-locale";
import { paperLabels, written } from "@/words";
import { findTallest } from "../slow";
import type { Work } from "../useWork";

/** Edges below this length in millimetres are hard to fold and to glue. */
const handy = 5;

export function PaperPanel({ work, model }: { work: Work; model: Model }) {
  useLocale();
  const { design, change } = work;
  const { height, paper, split, lowInk } = design;
  const [low, high] = limits.height;
  const [searching, setSearching] = useState(false);
  // From the shape itself, so that they belong to the height above even while the sheets are being laid out.
  const { spread, edges } = solidFor(design.shape);
  const [width, , depth] = spread.map((share) => Math.round(share * height));
  const shortest = Math.min(...edges.map((edge) => edge.length)) * height;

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
        {shortest < handy ? <p className="hint">{t("Its shortest edge is {length} mm long. A taller model is easier to fold and glue.", { length: written(Math.max(0.1, shortest)) })}</p> : null}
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
          {model.layout.taped ? <p className="hint">Where two sheets meet, both have a dotted line with the same letter. Cut one sheet along it, lay it on the line of the other and tape them together.</p> : null}
        </section>
      )}
      <section className="group">
        <Check label="Ink saver" hint="Prints only lines and numbers, for coloured paper or crayons." checked={lowInk} onChange={(next) => change({ lowInk: next })} />
      </section>
    </div>
  );
}
