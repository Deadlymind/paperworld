"use client";
import { useEffect, useRef } from "react";
import { limits, type Model } from "@/engine/design";
import { guideCount } from "@/engine/print";
import { plural, t } from "@/i18n";
import { Check } from "@/paper/Check";
import { Slider } from "@/paper/Slider";
import { useLocale } from "@/use-locale";
import type { Work } from "../useWork";

export function GluePanel({ work, model, at, onStep }: { work: Work; model: Model; at: number; onStep: (at: number) => void }) {
  useLocale();
  const { design, change } = work;
  const { steps, seams } = model.net;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const box = list.current;
    const tab = box?.children[Math.min(at, steps.length - 1)] as HTMLElement | undefined;
    if (!box || !tab) return;
    // Only the list moves, never the page.
    if (tab.offsetTop < box.scrollTop || tab.offsetTop + tab.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTo({ top: tab.offsetTop - box.clientHeight / 2 });
  }, [at, steps.length]);
  const pages = guideCount(model);
  return (
    <div className="panel-scroll">
      <section className="group">
        <h3>Order of gluing</h3>
        <ol className="step-list" ref={list}>
          {steps.map(({ seam }, index) => (
            <li key={seams[seam].number}>
              <button type="button" aria-label={t("Step {number}", { number: index + 1 })} aria-current={index === at ? "step" : undefined} data-done={index < at || undefined} onClick={() => onStep(index)}>
                {seams[seam].number}
              </button>
            </li>
          ))}
        </ol>
        <Check label="Print the gluing guide as well" hint={plural(pages, "Adds {count} page with a picture of every step.", "Adds {count} pages with a picture of every step.")} checked={design.guide} onChange={(guide) => change({ guide })} />
      </section>
      <section className="group">
        <Slider label="Glue tabs" value={design.tab} low={limits.tab[0]} high={limits.tab[1]} fine={0.5} unit="mm" onChange={(tab) => change({ tab }, "tab")} />
        {design.tab === 0 ? <p className="hint">Without tabs you close the edges with tape.</p> : null}
        <Check label="Numbers on the edges" checked={design.numbers} onChange={(numbers) => change({ numbers })} />
        <Check label="Fold lines" checked={design.folds} onChange={(folds) => change({ folds })} />
      </section>
    </div>
  );
}
