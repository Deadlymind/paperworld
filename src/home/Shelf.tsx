"use client";
import { Box } from "lucide-react";
import { memo, useMemo } from "react";
import { type Design, palettes } from "@/engine/design";
import { type PatternKind, patternKinds, usualSize } from "@/engine/patterns";
import { type ShapeRef, shapes } from "@/engine/solids";
import { toast, useIntake, writeKey } from "@/kit";
import { t } from "@/i18n";
import { Figure } from "@/paper/Figure";
import { PatternSwatch } from "@/paper/PatternSwatch";
import { useLocale } from "@/use-locale";
import { patternNames, shapeName } from "@/words";
import { inRow, useHome, workshopLink } from "./state";

const Item = memo(function Item({ design, shape, name }: { design: Design; shape: ShapeRef; /** In the language of the page. */ name: string }) {
  const shown = useMemo(() => inRow(design, shape), [design, shape]);
  return (
    <li>
      <a href={workshopLink(shown)}>
        <Figure design={shown} />
        <span data-user-content>{name}</span>
      </a>
    </li>
  );
});

const all: readonly ShapeRef[] = shapes.map(({ id }) => ({ kind: "shape", id }));

export function Shelf() {
  useLocale();
  const { design, change } = useHome();
  const intake = useIntake({
    accept: ".obj,.stl",
    dropText: t("Drop to unfold it into paper"),
    onFiles: ([file]) => {
      // The workshop picks it up there: a 3D file is too large for an address.
      writeKey("handover", file).then(
        () => location.assign("/editor/#open"),
        () => toast.error(t("{name} could not be passed on", { name: file.name }), { description: t("This browser has no room for it. Open the file in the workshop itself."), action: { label: t("Open the workshop"), onClick: () => location.assign("/editor/") } }),
      );
    },
  });
  const paint = (kind: PatternKind) => change({ pattern: { kind, size: usualSize[kind], colour: null } });
  return (
    <section className="field shelf" aria-labelledby="shelf-title">
      <div className="field-inner">
        <div className="shelf-head">
          <h2 id="shelf-title">Take one to the workshop</h2>
          <div className="shelf-looks">
            <fieldset className="swatches">
              <legend>Paper</legend>
              {palettes.map(({ id, name, papers }) => (
                <label key={id} title={name}>
                  <input type="radio" name="shelf-papers" checked={papers.join() === design.papers.join()} onChange={() => change({ papers })} aria-label={name} />
                  <span className="swatch-papers" aria-hidden="true">
                    {papers.map((colour, index) => (
                      <i key={`${index}${colour}`} style={{ background: colour }} />
                    ))}
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset className="swatches">
              <legend>Pattern</legend>
              {patternKinds
                .filter((kind) => kind !== "world")
                .map((kind) => (
                  <label key={kind} title={patternNames[kind]}>
                    <input type="radio" name="shelf-pattern" checked={design.pattern.kind === kind} onChange={() => paint(kind)} aria-label={patternNames[kind]} />
                    <PatternSwatch kind={kind} colour={design.papers[0]} />
                  </label>
                ))}
            </fieldset>
          </div>
        </div>
        <ul className="shelf-items">
          {all.map((shape) => (
            <Item key={shape.kind === "shape" ? shape.id : shape.kind} design={design} shape={shape} name={shapeName(shape)} />
          ))}
          <li>
            <button type="button" onClick={intake.pick}>
              <Box size={72} strokeWidth={1.25} aria-hidden="true" />
              <span>Your own STL or OBJ</span>
            </button>
          </li>
        </ul>
        {intake.field}
      </div>
    </section>
  );
}
