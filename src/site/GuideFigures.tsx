"use client";
// The same house in every step of the guide, drawn by the engine and not by hand.
import { useMemo } from "react";
import { build, type Design, firstDesign, withShape } from "@/engine/design";
import { cutLine } from "@/engine/draw";
import { outlineOf } from "@/engine/patterns";
import { foot } from "@/engine/sheets";
import { matrixText } from "@/engine/svg";
import { tableScene } from "@/engine/table";
import { boxOf, compose, through } from "@/engine/vec";
import { t } from "@/i18n";
import { Figure } from "@/paper/Figure";
import { Folded, oneShape } from "@/paper/Folded";
import { SheetMarks } from "@/paper/Sheet";
import { StepPicture } from "@/paper/StepPicture";
import { useLocale } from "@/use-locale";
import { sheetWords, shapeName } from "@/words";

const house: Design = { ...withShape(firstDesign, { kind: "shape", id: "house" }), height: 65 };
export const houseHeight = house.height;

function useHouse() {
  const language = useLocale();
  return useMemo(() => {
    void language;
    const model = build(house);
    return { model, page: model.layout.pages[0], words: sheetWords(shapeName(house.shape)) };
  }, [language]);
}

export const Finished = () => <Figure design={house} className="guide-figure" />;

/** The lower edge of the sheet, where the ruler is. */
export function Ruler() {
  const { model, page, words } = useHouse();
  const high = foot + 74;
  return (
    <svg className="guide-figure guide-sheet" viewBox={`0 ${page.h - high} 150 ${high}`} role="img" aria-label={t("The lower left corner of a printed sheet with a line of 50 mm")} direction="ltr">
      <rect y={page.h - high - 1} width={page.w} height={high + 1} fill="#fff" />
      <SheetMarks model={model} page={0} words={words} />
    </svg>
  );
}

/** The net beside the hole it was cut from. */
export function CutOut() {
  const { model, page } = useHouse();
  const { hole, net } = useMemo(() => {
    const line = page.placements.map(({ part, at }) => cutLine(model.net, part).map((point) => through(at, point)));
    return { hole: line.map(outlineOf).join(""), net: boxOf(line.flat()) };
  }, [model, page]);
  const { seen } = useMemo(() => tableScene(model, { open: 1, view: { yaw: 0, pitch: 90 }, climb: true }), [model]);
  const sheet = `M0 0H${page.w}V${page.h}H0Z${hole}`;
  const lifted = `translate(${page.w / 2 + 46} ${page.h / 2 + 20}) rotate(-7)`;
  return (
    <svg className="guide-figure" viewBox={`-6 ${net.y - 34} ${page.w + 66} ${net.h + 78}`} aria-hidden="true" focusable="false" direction="ltr">
      <path d={sheet} className="cast" fillRule="evenodd" transform="translate(2 3)" />
      <path d={sheet} fill="#fff" fillRule="evenodd" />
      <path d={hole} className="cast" transform={`translate(4 6) ${lifted} translate(${-page.w / 2} ${-page.h / 2})`} />
      <g transform={lifted}>
        <Folded model={model} seen={seen} depth={0} />
      </g>
    </svg>
  );
}

/** Half folded, seen from the side. */
export function HalfFolded() {
  const { model } = useHouse();
  const { scene, frame } = useMemo(() => {
    const scene = tableScene(model, { open: 0.42, view: { yaw: 24, pitch: 34 }, climb: false });
    const box = boxOf([...scene.seen.flatMap(({ shape }) => shape), ...scene.cast.flat()]);
    return { scene, frame: `${box.x - 2} ${box.y - 2} ${box.w + 4} ${box.h + 4}` };
  }, [model]);
  return (
    <svg className="guide-figure" viewBox={frame} aria-hidden="true" focusable="false" direction="ltr">
      <path d={oneShape(scene.cast)} className="cast" />
      <Folded model={model} seen={scene.seen} />
    </svg>
  );
}

export function Glued() {
  const { model } = useHouse();
  const last = model.net.steps.length - 1;
  return <StepPicture model={model} step={Math.min(3, last)} t={0.3} width={130} height={92} className="guide-figure guide-sheet" />;
}

/** A page that somebody has already cut something out of. */
export function EmptySheet() {
  const { model, page } = useMemo(() => {
    const model = build({ ...withShape(firstDesign, { kind: "shape", id: "star" }), height: 120, split: false });
    return { model, page: model.layout.pages[0] };
  }, []);
  const hole = page.placements.map(({ part, at }) => outlineOf(cutLine(model.net, part).map((point) => through(at, point)))).join("");
  const sheet = `M0 0H${page.w}V${page.h}H0Z${hole}`;
  return (
    <svg className="lost-sheet" viewBox={`-10 -10 ${page.w + 40} ${page.h + 40}`} aria-hidden="true" focusable="false">
      <g transform={`rotate(6 ${page.w / 2} ${page.h / 2})`}>
        <path d={sheet} className="cast" fillRule="evenodd" transform={matrixText(compose([1, 0, 0, 1, 3, 5], [1, 0, 0, 1, 0, 0]))} />
        <path d={sheet} fill="#fff" fillRule="evenodd" />
      </g>
    </svg>
  );
}
