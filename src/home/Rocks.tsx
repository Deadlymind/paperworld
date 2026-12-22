"use client";
import { Dices } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { type Design, withShape } from "@/engine/design";
import { biggestSeed, grown, type ShapeRef, solidFor } from "@/engine/solids";
import { plural, t } from "@/i18n";
import { Figure } from "@/paper/Figure";
import { NumberField } from "@/paper/NumberField";
import { useLocale } from "@/use-locale";
import { Ear } from "./Ear";
import { useHome, workshopLink } from "./state";

type Kind = "rock" | "gem";
const kinds: readonly Kind[] = ["rock", "gem"];

export function Rocks() {
  useLocale();
  const { design } = useHome();
  const [kind, setKind] = useState<Kind>("rock");
  const [seed, setSeed] = useState(4711);
  const [detail, setDetail] = useState<Record<Kind, number>>({ rock: 16, gem: 6 });
  const { fewest, most } = grown[kind];
  const grownDesign = useMemo<Design>(() => ({ ...withShape(design, { kind, seed, detail: detail[kind] }), height: 80, paper: "A4", split: true }), [design, kind, seed, detail]);
  const shown = useDeferredValue(grownDesign);
  const faces = solidFor(shown.shape).faces.length;
  const following: ShapeRef = { kind, seed: seed >= biggestSeed ? 1 : seed + 1, detail: detail[kind] };

  return (
    <section className="field rocks" aria-labelledby="rocks-title">
      <div className="field-inner rocks-grid">
        <div className="rocks-words">
          <h2 id="rocks-title">Every number is another rock</h2>
          <div className="rocks-number">
            <NumberField label="Number of the rock" value={seed} low={1} high={biggestSeed} onChange={(value) => setSeed(Math.round(value))} />
            <button type="button" className="button button-white" onClick={() => setSeed(1 + Math.floor(Math.random() * biggestSeed))}>
              <Dices size={22} strokeWidth={2} aria-hidden="true" />
              Roll another
            </button>
          </div>
          <p className="lead">Type a birthday, a house number or a year. The same number always grows the same shape, on every device.</p>
          <div className="rocks-controls">
            <fieldset className="choice">
              <legend>Kind</legend>
              {kinds.map((one) => (
                <label key={one}>
                  <input type="radio" name="rocks-kind" value={one} checked={kind === one} onChange={() => setKind(one)} />
                  <span>{grown[one].name}</span>
                </label>
              ))}
            </fieldset>
            <div className="slider">
              <label htmlFor="rocks-detail">{kind === "rock" ? "Corners" : "Sides"}</label>
              <input id="rocks-detail" type="range" min={fewest} max={most} value={detail[kind]} style={{ "--at": `${((detail[kind] - fewest) / (most - fewest)) * 100}%` } as React.CSSProperties} onChange={(event) => setDetail({ ...detail, [kind]: Number(event.currentTarget.value) })} />
              <output>{plural(faces, "{count} face", "{count} faces")}</output>
            </div>
          </div>
          <a className="button button-sun" href={workshopLink(grownDesign)}>
            {t("Open number {number} in the workshop", { number: seed })}
          </a>
        </div>
        <Figure design={shown} className="rocks-figure" />
      </div>
      <Ear design={grownDesign} next={following} onNext={() => setSeed(following.seed)} />
    </section>
  );
}
