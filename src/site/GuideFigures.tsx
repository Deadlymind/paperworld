"use client";
// The same house in every step of the guide, drawn by the engine and not by hand.
import { useMemo } from "react";
import { build, type Design, firstDesign, withShape } from "@/engine/design";
import { cutLine, pageMarks } from "@/engine/draw";
import { outlineOf } from "@/engine/patterns";
import { foot } from "@/engine/sheets";
import { matrixText } from "@/engine/svg";
import { tableScene } from "@/engine/table";
import { boxOf, compose, type Matrix, through, turn } from "@/engine/vec";
import { t } from "@/i18n";
import { Figure } from "@/paper/Figure";
import { Folded, oneShape } from "@/paper/Folded";
import { SheetMarks } from "@/paper/Sheet";
import { StepPicture } from "@/paper/StepPicture";
import { useLocale } from "@/use-locale";
import { sheetWords, shapeName } from "@/words";

/** Plum walls and a tomato roof show on every paper that lies behind them. */
const house: Design = { ...withShape(firstDesign, { kind: "shape", id: "house" }), papers: ["#e4462a", "#6b3fa0", "#bee1f4", "#6b3fa0"], height: 65 };

function useHouse() {
  const language = useLocale();
  return useMemo(() => {
    void language;
    const model = build(house);
    return { model, page: model.layout.pages[0], words: sheetWords(shapeName(house.shape)) };
  }, [language]);
}

export const Finished = () => <Figure design={house} className="guide-figure" />;

/** The lower left corner of the sheet, where the ruler is. */
export function Ruler() {
  const { model, page, words } = useHouse();
  // The line below the net explains cut, fold and glue. The picture ends behind "fold", however long that word is in a
  // language, and "glue" does not stand half on its edge.
  const [glue, line] = useMemo(() => {
    for (const mark of pageMarks(model, 0, words)) {
      const found = mark.kind === "path" && mark.d.match(/^M([\d.]+) ([\d.]+)l1\.4-2\.2h4l1\.4 2\.2Z$/);
      if (found) return [Number(found[1]), Number(found[2])];
    }
    return [120, 0];
  }, [model, words]);
  const more = Math.max(1, (glue + 14) / 134);
  const high = (foot + 100) * more - 16;
  return (
    <svg className="guide-figure guide-corner" viewBox={`-16 ${page.h - high} ${156 * more} ${high + 16}`} preserveAspectRatio="xMinYMax slice" role="img" aria-label={t("The lower left corner of a printed sheet with a line of 50 mm")} direction="ltr">
      <rect x={2} y={3} width={page.w} height={page.h} className="cast" />
      <rect width={page.w} height={page.h} fill="#fff" />
      <SheetMarks model={model} page={0} words={words} />
      {line > 0 && <rect x={glue - 1} y={line - 3.4} width={page.w - glue} height={4.4} fill="#fff" />}
    </svg>
  );
}

/** The net beside the hole it was cut from. */
export function CutOut() {
  const { model, page } = useHouse();
  const { sheet, seen, lying, cast, frame } = useMemo(() => {
    const line = page.placements.map(({ part, at }) => cutLine(model.net, part).map((point) => through(at, point)));
    const lying = compose([1, 0, 0, 1, page.w / 2 + 152, page.h / 2 + 12], turn(9));
    const moved = line.map((points) => points.map((point) => through(compose(lying, [1, 0, 0, 1, -page.w / 2, -page.h / 2]), point)));
    const box = boxOf([...line.flat(), ...moved.flat()]);
    return {
      sheet: `M0 0H${page.w}V${page.h}H0Z${line.map(outlineOf).join("")}`,
      seen: tableScene(model, { open: 1, view: { yaw: 0, pitch: 90 }, climb: true }).seen,
      lying,
      cast: moved.map(outlineOf).join(""),
      frame: [box.x - 10, box.y - 8, box.w + 20, box.h + 16].map((value) => value.toFixed(1)).join(" "),
    };
  }, [model, page]);
  const drop: Matrix = [1, 0, 0, 1, 2, 3];
  return (
    <svg className="guide-figure" viewBox={frame} aria-hidden="true" focusable="false" direction="ltr">
      <path d={sheet} className="cast" fillRule="evenodd" transform={matrixText(drop)} />
      <path d={sheet} fill="#fff" fillRule="evenodd" />
      <path d={cast} className="cast" transform="translate(4 6)" />
      <g transform={matrixText(lying)}>
        <Folded model={model} seen={seen} depth={0} />
      </g>
    </svg>
  );
}

/** Half folded, seen from the side. */
export function HalfFolded() {
  const { model } = useHouse();
  const { scene, frame } = useMemo(() => {
    const scene = tableScene(model, { open: 0.28, view: { yaw: 200, pitch: 24 }, climb: false, turned: 0 });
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
  return <StepPicture model={model} step={Math.min(3, last)} t={0.3} width={130} height={92} className="guide-figure guide-card" />;
}

/** Turned a little, the sheet needs this much room around it. */
const around = 24;
/** A page that somebody has already been cut out of: the net of a frustum looks like a person. */
export function EmptySheet() {
  const { page, sheet } = useMemo(() => {
    const model = build({ ...withShape(firstDesign, { kind: "shape", id: "frustum" }), height: 70, split: false });
    const page = model.layout.pages[0];
    const hole = page.placements.map(({ part, at }) => outlineOf(cutLine(model.net, part).map((point) => through(at, point)))).join("");
    return { page, sheet: `M0 0H${page.w}V${page.h}H0Z${hole}` };
  }, []);
  return (
    <svg className="lost-sheet" viewBox={`${-around} ${-around} ${page.w + 2 * around} ${page.h + 2 * around}`} aria-hidden="true" focusable="false">
      <g transform={`rotate(6 ${page.w / 2} ${page.h / 2})`}>
        <path d={sheet} className="cast" fillRule="evenodd" transform="translate(3 5)" />
        <path d={sheet} fill="#fff" fillRule="evenodd" />
      </g>
    </svg>
  );
}
