"use client";
import { type CSSProperties, useDeferredValue, useMemo } from "react";
import { build, limits, type Model } from "@/engine/design";
import { type Page, type PaperName, paperNames } from "@/engine/sheets";
import { standScene, usualView } from "@/engine/table";
import { boxOf } from "@/engine/vec";
import { t } from "@/i18n";
import { Folded } from "@/paper/Folded";
import { NumberField } from "@/paper/NumberField";
import { Sheet } from "@/paper/Sheet";
import { useLocale } from "@/use-locale";
import { paperLabels, sheetCount, sheetWords, shapeName, usedPaper, written } from "@/words";
import { Ear } from "./Ear";
import { useHome, workshopLink } from "./state";

/** Something everyone has at home: a new pencil is 175 mm long. */
const pencil = 175;

/** The model beside a pencil, both to the same scale. Models that outgrow the picture make it zoom out. */
function BesidePencil({ model }: { model: Model }) {
  const { seen } = standScene(model, { ...usualView(model.design.shape), pitch: 9 });
  const box = boxOf(seen.flatMap(({ shape }) => shape));
  const at = box.x + box.w + 18;
  const [wide, high] = [Math.max(box.w + 34, 210), Math.max(box.h + 6, pencil + 6)];
  const middle = box.x + (box.w + 26) / 2;
  const foot = box.y + box.h;
  const frame = [middle - wide / 2, foot - high, wide, high].map((value) => value.toFixed(1)).join(" ");
  return (
    <svg viewBox={frame} preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
      <Folded model={model} seen={seen} />
      <g transform={`translate(${at.toFixed(1)} ${(foot - pencil).toFixed(1)})`}>
        <path d={`M0 ${pencil}V24H8V${pencil}Z`} fill="var(--leaf)" />
        <path d={`M2.7 ${pencil}V24H5.3V${pencil}Z`} fill="#4bb886" />
        <path d="M0 24L4 0L8 24Z" fill="#f3d9b4" />
        <path d="M2.85 7L4 0L5.15 7Z" fill="var(--ink)" />
      </g>
    </svg>
  );
}

/** In how many columns and rows the sheets are largest, in a room that is `wide` times as wide as it is high. */
function gridOf(pages: readonly Page[], wide: number): [number, number] {
  const [w, h] = [Math.max(...pages.map((page) => page.w)), Math.max(...pages.map((page) => page.h))];
  const sizeOf = (columns: number) => Math.min(wide / (columns * w), 1 / (Math.ceil(pages.length / columns) * h));
  let best = 1;
  for (let columns = 2; columns <= pages.length; columns += 1) if (sizeOf(columns) > sizeOf(best)) best = columns;
  return [best, Math.ceil(pages.length / best)];
}
/** All sheets share one room, however many there are, so that nothing below them moves while the height changes. */
function roomFor(pages: readonly Page[]): CSSProperties {
  const [[columns, rows], [wideColumns, wideRows]] = [gridOf(pages, 1.2), gridOf(pages, 2.4)];
  return { "--columns": columns, "--rows": rows, "--wide-columns": wideColumns, "--wide-rows": wideRows, "--w": Math.max(...pages.map((page) => page.w)), "--h": Math.max(...pages.map((page) => page.h)) } as CSSProperties;
}

export function Size() {
  const language = useLocale();
  const { design, next, choose, change } = useHome();
  const shown = useDeferredValue(design);
  const model = useMemo(() => build(shown), [shown]);
  const words = useMemo(() => {
    void language;
    return sheetWords(shapeName(shown.shape));
  }, [shown.shape, language]);
  const { pages, use } = model.layout;
  const [low, high] = limits.height;

  return (
    <section className="field size" aria-labelledby="size-title">
      <div className="field-inner size-grid">
        <div className="size-words">
          <h2 id="size-title">Make it as tall as a ruler</h2>
          <p className="lead">Large models are cut into parts that each fit on one sheet. Only when a single face is larger than the paper do you tape sheets together.</p>
          <div className="size-control">
            <label htmlFor="size-height">Finished height</label>
            <input id="size-height" type="range" min={low} max={high} step={5} value={design.height} style={{ "--at": `${((design.height - low) / (high - low)) * 100}%` } as CSSProperties} aria-valuetext={t("{length} mm", { length: written(design.height) })} onChange={(event) => change({ height: Number(event.currentTarget.value) })} />
            <NumberField label="Finished height" value={design.height} low={low} high={high} unit="mm" onChange={(height) => change({ height })} />
          </div>
          <fieldset className="choice">
            <legend>Paper</legend>
            {paperNames
              .filter((paper) => paper !== "Full")
              .map((paper: PaperName) => (
                <label key={paper}>
                  <input type="radio" name="size-paper" value={paper} checked={design.paper === paper} onChange={() => change({ paper })} />
                  <span>{paperLabels[paper]}</span>
                </label>
              ))}
          </fieldset>
        </div>
        <div className="size-scale" aria-hidden="true">
          <BesidePencil model={model} />
          <p>{t("Beside a new pencil, {length} mm", { length: pencil })}</p>
        </div>
        <div className="size-result">
          <p className="size-count" aria-live="polite">
            <strong>{sheetCount(pages.length, shown.paper)}</strong> <span>{usedPaper(use)}</span>
          </p>
          <div className="size-sheets" style={roomFor(pages)}>
            {pages.map((page, index) => (
              <Sheet key={`${index}/${page.placements[0]?.part}`} model={model} page={index} words={words} style={{ "--mine": page.w } as CSSProperties} />
            ))}
          </div>
          <a className="button button-main" href={workshopLink(design)}>
            Open this model in the workshop
          </a>
        </div>
      </div>
      <Ear design={design} next={next} onNext={() => choose(next)} />
    </section>
  );
}
