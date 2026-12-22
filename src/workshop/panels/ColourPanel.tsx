"use client";
import { Box, ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import { inkOn } from "@/engine/colour";
import { cleanText, type Design, limits, type Model, type Papers, palettes, type Skin } from "@/engine/design";
import { type Pattern, type PatternKind, patternKinds, patternSizes, usualSize } from "@/engine/patterns";
import { plural, t } from "@/i18n";
import { PatternSwatch } from "@/paper/PatternSwatch";
import { Slider } from "@/paper/Slider";
import { useLocale } from "@/use-locale";
import { patternNames } from "@/words";
import type { Work } from "../useWork";

type Props = { work: Work; model: Model; selected: ReadonlySet<number>; onSelect: (faces: readonly number[]) => void };

const samePapers = (a: Papers, b: Papers) => a.every((colour, index) => colour === b[index]);

function Ink({ label, value, onChange }: { label: string; value: string; onChange: (colour: string) => void }) {
  return <input type="color" className="paper-colour" aria-label={label} title={label} value={value} onChange={(event) => onChange(event.currentTarget.value.toLowerCase())} />;
}

/** Which pattern, how large and in which colour. */
function PatternChoice({ name, pattern, paper, asModel, onChange }: { name: string; pattern: Pattern | null; paper: string; /** Offers "As the model" first. */ asModel?: boolean; onChange: (pattern: Pattern | null, label?: string) => void }) {
  const kinds: readonly (PatternKind | null)[] = asModel ? [null, ...patternKinds] : patternKinds;
  return (
    <>
      <fieldset className="swatches">
        <legend>Pattern</legend>
        {kinds.map((kind) => (
          <label key={kind ?? "model"} title={kind ? patternNames[kind] : "As the model"}>
            <input type="radio" name={name} checked={(pattern?.kind ?? null) === kind} onChange={() => onChange(kind && { kind, size: usualSize[kind], colour: null })} aria-label={kind ? patternNames[kind] : "As the model"} />
            {kind ? (
              <PatternSwatch kind={kind} colour={paper} />
            ) : (
              <span className="as-model" aria-hidden="true" style={{ background: paper, color: inkOn(paper) }}>
                <Box size={26} strokeWidth={2} />
              </span>
            )}
          </label>
        ))}
      </fieldset>
      {pattern && pattern.kind !== "plain" ? (
        <>
          <Slider label="Size of the pattern" value={pattern.size} low={patternSizes.smallest} high={patternSizes.largest} step={0.5} unit="mm" onChange={(size) => onChange({ ...pattern, size }, "pattern size")} />
          <div className="row">
            <span>Colour of the pattern</span>
            <Ink label="Colour of the pattern" value={pattern.colour ?? "#ffffff"} onChange={(colour) => onChange({ ...pattern, colour }, "pattern colour")} />
            <button type="button" className="quiet-button" disabled={pattern.colour === null} onClick={() => onChange({ ...pattern, colour: null })}>
              Automatic
            </button>
          </div>
        </>
      ) : null}
    </>
  );
}

function WholeModel({ design, change }: { design: Design; change: Work["change"] }) {
  const { papers, pattern } = design;
  const paint = (index: number, colour: string) => change((now) => ({ ...now, papers: now.papers.map((old, at) => (at === index ? colour : old)) as unknown as Papers }), `paper ${index}`);
  return (
    <>
      <section className="group">
        <fieldset className="swatches palettes">
          <legend>Papers</legend>
          {palettes.map(({ id, name, papers: these }) => (
            <label key={id} title={name}>
              <input type="radio" name="palette" checked={samePapers(these, papers)} onChange={() => change({ papers: these })} aria-label={name} />
              <span className="swatch-papers" aria-hidden="true">
                {these.map((colour, index) => (
                  <i key={`${index}${colour}`} style={{ background: colour }} />
                ))}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="four-papers">
          {papers.map((colour, index) => (
            <Ink key={`paper${index}`} label={t("Paper {number}", { number: index + 1 })} value={colour} onChange={(next) => paint(index, next)} />
          ))}
        </div>
        <button type="button" className="quiet-button" onClick={() => change((now) => ({ ...now, papers: [...now.papers.slice(1), now.papers[0]] as unknown as Papers }))}>
          <RotateCw size={18} strokeWidth={2} aria-hidden="true" />
          <span>Rotate palette</span>
        </button>
      </section>
      <section className="group">
        <PatternChoice name="pattern" pattern={pattern} paper={papers[0]} onChange={(next, label) => change({ pattern: next ?? pattern }, label)} />
      </section>
    </>
  );
}

function SomeFaces({ model, selected, change }: { model: Model; selected: readonly number[]; change: Work["change"] }) {
  const { design, art } = model;
  const [first] = selected;
  const skins = selected.map((id): Skin => design.faces[id] ?? {});
  const [skin] = skins;
  const fill = art[first].fill;
  const dress = (part: Skin, label?: string) =>
    change((now) => {
      const faces = { ...now.faces };
      for (const id of selected) {
        const next: Skin = { ...faces[id], ...part };
        // Whatever is undefined goes back to what the model wears.
        for (const key of ["fill", "pattern", "text"] as const) if (next[key] === undefined) delete next[key];
        if (Object.keys(next).length) faces[id] = next;
        else delete faces[id];
      }
      return { ...now, faces };
    }, label && `${label} ${selected.join()}`);
  return (
    <>
      <section className="group">
        <fieldset className="swatches">
          <legend>Paper</legend>
          {design.papers.map((colour, index) =>
            // Porcelain is four times the same white.
            design.papers.indexOf(colour) < index ? null : (
              <label key={colour} title={t("Paper {number}", { number: index + 1 })}>
                <input type="radio" name="face-paper" checked={fill === colour} onChange={() => dress({ fill: colour })} aria-label={t("Paper {number}", { number: index + 1 })} />
                <span className="as-model" aria-hidden="true" style={{ background: colour }} />
              </label>
            ),
          )}
          <Ink label="Another colour" value={fill} onChange={(colour) => dress({ fill: colour }, "fill")} />
        </fieldset>
        <label className="field-line">
          <span>Face label</span>
          <input type="text" data-user-content="" maxLength={limits.text} value={skin.text ?? ""} placeholder={selected.length > 1 ? undefined : String(first + 1)} onChange={(event) => dress({ text: cleanText(event.currentTarget.value) || undefined }, "text")} />
        </label>
      </section>
      <section className="group">
        <PatternChoice name="face-pattern" asModel pattern={skin.pattern ?? null} paper={fill} onChange={(pattern, label) => dress({ pattern: pattern ?? undefined }, label)} />
      </section>
      <section className="group">
        <button type="button" className="quiet-button" disabled={skins.every((one) => !Object.keys(one).length)} onClick={() => dress({ fill: undefined, text: undefined, pattern: undefined })}>
          {selected.length > 1 ? "Reset these faces" : "Reset face"}
        </button>
      </section>
    </>
  );
}

export function ColourPanel({ work, model, selected, onSelect }: Props) {
  useLocale();
  const { design, change } = work;
  const count = model.net.faces.length;
  const chosen = [...selected].filter((id) => id < count);
  const [first] = chosen;
  const step = (by: number) => onSelect([first === undefined ? (by > 0 ? 0 : count - 1) : (first + by + count) % count]);
  return (
    <div className="panel-scroll">
      <div className="scope">
        <select aria-label="What to colour" value={chosen.length > 1 ? "some" : (first ?? "all")} onChange={(event) => onSelect(event.currentTarget.value === "all" ? [] : [Number(event.currentTarget.value)])}>
          <option value="all">All faces</option>
          {chosen.length > 1 ? <option value="some">{plural(chosen.length, "{count} face", "{count} faces")}</option> : null}
          {model.net.faces.map(({ id }) => (
            <option key={id} value={id}>
              {t("Face {number}", { number: id + 1 })}
            </option>
          ))}
        </select>
        <button type="button" className="tool-button" aria-label="Previous face" onClick={() => step(-1)}>
          <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" />
        </button>
        <button type="button" className="tool-button" aria-label="Next face" onClick={() => step(1)}>
          <ChevronRight size={22} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <p className="hint">{chosen.length ? "Hold Shift and click to choose more faces." : "Click a face on the model or on the sheet to colour it on its own."}</p>
      {chosen.length ? <SomeFaces model={model} selected={chosen} change={change} /> : <WholeModel design={design} change={change} />}
    </div>
  );
}
