"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { plural, t } from "@/i18n";
import { Figure } from "@/paper/Figure";
import { useTween } from "@/paper/motion";
import { LitSeam, Sheet } from "@/paper/Sheet";
import { StepPicture } from "@/paper/StepPicture";
import { useLocale } from "@/use-locale";
import { sheetWords, shapeName } from "@/words";
import { Ear } from "./Ear";
import { useHome } from "./state";

/** Far enough apart to see both edges and the tab between them. */
const apart = 0.42;

export function Gluing() {
  const language = useLocale();
  const { design, model, next, choose } = useHome();
  const { steps, seams } = model.net;
  const [at, setAt] = useState(0);
  const closing = useTween(apart);
  const strip = useRef<HTMLOListElement>(null);
  const done = at >= steps.length;
  const words = useMemo(() => {
    void language;
    return sheetWords(shapeName(model.design.shape));
  }, [model, language]);

  // Another model starts from its first edge.
  const [of, setOf] = useState(model.net);
  if (of !== model.net) {
    setOf(model.net);
    setAt(0);
  }
  useEffect(() => {
    const list = strip.current;
    const tab = list?.children[Math.min(at, steps.length - 1)] as HTMLElement | undefined;
    // Only the strip moves, never the page.
    if (list && tab) list.scrollTo({ left: tab.offsetLeft - list.clientWidth / 2 + tab.clientWidth / 2, behavior: "auto" });
  }, [at, steps.length]);

  const go = (step: number) => {
    closing.set(apart);
    setAt(step);
  };
  const forward = async () => {
    if (done) return go(0);
    if (!(await closing.to(1, 420))) return;
    closing.set(apart);
    setAt((now) => now + 1);
  };
  const step = steps[Math.min(at, steps.length - 1)];
  const seam = seams[step.seam];
  const folds = step.folds.length;

  return (
    <section className="field gluing" aria-labelledby="gluing-title">
      <div className="field-inner gluing-grid">
        <div className="gluing-words">
          <h2 id="gluing-title">It knows which edge to glue next</h2>
          <p className="lead">The order comes from the net itself, so the model closes edge by edge and you can reach inside until the last one.</p>
          <p className="gluing-now" aria-live="polite">
            {done
              ? plural(seams.length, "Finished after {count} edge.", "Finished after {count} edges.")
              : folds
                ? plural(folds, "Fold {count} line, then glue the two edges with the number {number}.", "Fold {count} lines, then glue the two edges with the number {number}.", { number: seam.number })
                : t("Nothing to fold: glue the two edges with the number {number}.", { number: seam.number })}
          </p>
          <ol className="steps" ref={strip} aria-label="Steps">
            {steps.map((one, index) => (
              <li key={seams[one.seam].number}>
                <button type="button" aria-label={t("Step {number}", { number: index + 1 })} aria-current={index === at ? "step" : undefined} data-done={index < at || undefined} onClick={() => go(index)}>
                  {index + 1}
                </button>
              </li>
            ))}
          </ol>
          <div className="buttons">
            <button type="button" className="button" disabled={at === 0} onClick={() => go(at - 1)}>
              Back
            </button>
            <button type="button" className="button button-ink" onClick={() => void forward()}>
              {done ? "Start again" : "Glue this edge"}
            </button>
          </div>
        </div>
        <div className="gluing-picture">
          {done ? <Figure design={model.design} className="gluing-step" /> : <StepPicture model={model} step={at} t={closing.value} className="gluing-step" />}
          <Sheet model={model} words={words} className="gluing-sheet">
            {done ? null : <LitSeam model={model} page={0} seam={seam} scale={1.5} />}
          </Sheet>
        </div>
      </div>
      <Ear design={design} next={next} onNext={() => choose(next)} />
    </section>
  );
}
