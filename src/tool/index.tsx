"use client";
import { useRef, useState, useMemo } from "react";
import { Upload, RotateCcw, Shuffle } from "lucide-react";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { instructions, modelLabel, percentage } from "./copy";
import { defaults, palettes } from "./presets";
import {
  create,
  collection,
  type Decoration,
  ringSides,
  fitHeight,
  ModelError,
  type Mesh,
  unfold,
  explode,
  readOBJ,
} from "./model";
import { project } from "./paper";
import { Studio } from "./studio";
import "./studio.css";

const library = collection.map((name) => {
  const mesh = create(name);
  const { model } = unfold(mesh, 70, defaults, 0, false);
  return {
    name,
    mesh,
    thumbnail:
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(project(model, -24, 21)),
  };
});
export default function PaperWorld() {
  const lang = useLocale();
  const [{ name, mesh, count }, setShape] = useState<{ name: string; mesh: Mesh; count?: number }>(
    library[0],
  );
  const [selected, select] = useState(0);
  const [designs, setDesigns] = useState<Record<string, Record<number, Decoration>>>({});
  const sides = count ?? ringSides[name];
  const designKey = name + (sides ?? "");
  const edits = designs[designKey];
  const current = edits?.[selected];
  function decorate(change: Decoration) {
    setDesigns({ ...designs, [designKey]: { ...edits, [selected]: { ...current, ...change } } });
  }
  const [height, resize] = useState(72),
    [colors, tint] = useState(defaults),
    [tab, setTabs] = useState(5),
    [guide, number] = useState(true);
  const [spread, setSpread] = useState(0),
    [msg, error] = useState("");
  const open = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [paperSize, setPaperSize] = useState("a4");
  const craft = useMemo(
    () => unfold(mesh, height, colors, tab, guide, edits),
    [mesh, height, colors, tab, guide, edits],
  );
  const fit = useMemo(() => paperSize === "custom" ? undefined :
    fitHeight(mesh, height, tab, paperSize), [mesh, height, tab, paperSize]);
  async function load(file: File) {
    const id = ++request.current;
    try {
      if (file.size > 200000) throw new ModelError("Use an OBJ file of 200 KB or less.");
      const raw = await file.text();
      if (id !== request.current) return;
      const obj = readOBJ(raw);
      unfold(obj, height, colors, tab, guide);
      select(0);
      setDesigns((old) => ({ ...old, "Imported OBJ": {} }));
      setShape({ name: "Imported OBJ", mesh: obj });
      error("");
    } catch (e) {
      if (id === request.current)
        error(e instanceof ModelError ? e.message : "Could not open OBJ.");
    }
  }
  function size(v: number) {
    request.current++;
    try {
      unfold(mesh, v, colors, tab, guide);
      resize(v);
      error("");
    } catch {
      error("Some facets are too small. Increase the model height.");
    }
  }
  return (
    <Studio
      slug="paperworld"
      title="Papercraft workshop"
      tagline="Choose a shape, colour its faces and print the pattern to cut and fold."
      label={modelLabel(name, craft.model.length)}
      size={paperSize}
      setSize={setPaperSize}
      selected={selected}
      select={select}
      fitControl={fit && (
        <button type="button" className="btn" translate="no" onClick={() => size(fit)}>
          {t("Fit one sheet · {height} mm tall", { height: fit })}
        </button>
      )}
      faces={craft.faces}
      model={explode(craft.model, spread)}
      note={instructions(
        lang,
        t("Fold with the printed side facing out."),
        guide && t("Match edges with the same number."),
        tab
          ? t("Fold the tabs inwards and glue them in place.")
          : t("Join the edges using tape on the inside."),
        craft.missing > 0 && plural(
          craft.missing,
          "Tape {count} narrow seam without tabs.",
          "Tape {count} narrow seams without tabs.",
        ),
      )}
      stageControls={
        <div className="bar">
          <label htmlFor="explode">Separate faces</label>
          <input
            id="explode"
            type="range"
            style={{ flex: "1 1 95px" }}
            value={spread}
            onChange={(e) => setSpread(+e.target.value)}
          />
          <span className="code" translate="no">{percentage(lang, spread / 100)}</span>
          <button
            type="button"
            className="tool"
            aria-label="Reassemble"
            onClick={() => setSpread(0)}
          >
            <RotateCcw />
          </button>
        </div>
      }
    >
      <div className="part">
        <div className="tools end">
          <h2>Pattern library</h2>
          <button
            type="button"
            className="btn"
            onClick={() => open.current?.click()}
          >
            <Upload />
            OBJ
          </button>
          <input
            type="file"
            ref={open}
            hidden
            accept=".obj"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) load(file);
              e.target.value = "";
            }}
          />
        </div>
        <div className="thirds gallery">
          {library.map((shape) => (
            <button
              type="button"
              key={shape.name}
              onClick={() => {
                request.current++;
                select(0);
                setShape(shape);
                error("");
              }}
              aria-pressed={shape.name === name}
            >
              <svg viewBox="0 0 56 56" aria-hidden="true">
                <image href={shape.thumbnail} width="56" height="56" />
              </svg>
              <span translate="no">{t(shape.name)}</span>
            </button>
          ))}
        </div>
        <p className="hint">
          Or import a closed, convex OBJ with up to 60 faces and shared
          vertices.
        </p>
        {msg && (
          <p role="alert" className="message" translate="no">
            {t(msg)}
          </p>
        )}
      </div>
      <div className="part">
        <h2>Build settings</h2>
        {sides && (
          <label>
            Sides around the model
            <select className="field" value={sides} onChange={(e) => {
              const next = Number(e.target.value);
              request.current++;
              select(0);
              setShape({ name, mesh: create(name, next), count: next });
              error("");
            }}>
              {[3,4,5,6,7,8,9,10].filter((n) => name !== "Lantern" || n >= 5)
                .map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        <label>
          <span className="tools end">
            Finished height<span className="code" translate="no">{t("{length} mm", { length: height })}</span>
          </span>
          <input
            type="range"
            min={35}
            max={125}
            value={height}
            onChange={(e) => size(+e.target.value)}
          />
        </label>
        <label>
          <span className="tools end">
            Glue tabs
            <span className="code" translate="no">
              {tab ? t("Up to {width} mm", { width: tab }) : t("Off")}
            </span>
          </span>
          <input
            type="range"
            min={0}
            max={10}
            value={tab}
            onChange={(e) => setTabs(+e.target.value)}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={guide}
            onChange={(e) => number(e.target.checked)}
          />
          <span translate="no">
            {plural(craft.seam, "Number the {count} matching seam", "Number the {count} matching seams")}
          </span>
        </label>
      </div>
      <div className="part">
        <div className="tools end">
          <h2>Facet colours</h2>
          <button
            type="button"
            className="tool"
            aria-label="Rotate palette"
            onClick={() => tint([colors[3], ...colors.slice(0, 3)])}
          >
            <Shuffle />
          </button>
        </div>
        <div className="swatches">
          {palettes.map(([label, ...values]) => (
            <button
              type="button"
              key={label}
              onClick={() => tint(values)}
              aria-pressed={colors.join() === values.join()}
              translate="no"
              aria-label={t(label)}
              title={t(label)}
              style={{
                background:
                  "conic-gradient(" +
                  values
                    .map(
                      (col, i) =>
                        col + " " + i * 25 + "% " + (i + 1) * 25 + "%",
                    )
                    .join() +
                  ")",
              }}
            />
          ))}
        </div>
        <div className="tools">
          {[1, 2, 3, 4].map((slot, i) => (
            <input
              type="color"
              key={slot}
              translate="no"
              aria-label={t("Palette colour {number}", { number: slot })}
              style={{ flex: "1" }}
              value={colors[i]}
              onChange={(e) =>
                tint(colors.map((c, k) => (i === k ? e.target.value : c)))
              }
            />
          ))}
        </div>
      </div>
      <div className="part" id="face-editor">
        <div className="tools end">
          <h2>Personalise a face</h2>
          <button type="button" className="btn" disabled={!current?.fill && !current?.text}
            onClick={() => decorate({ text: "", fill: undefined })}>Reset face</button>
        </div>
        <div className="split">
          <label>
            Face number
            <select className="field" translate="no" value={selected} onChange={(e) => select(Number(e.target.value))}>
              {craft.model.map((f, i) => <option key={f.id} value={i}>{i+1}{edits?.[i]?.text ? " · " + edits[i].text : ""}</option>)}
            </select>
          </label>
          <label>
            Face colour
            <input type="color" value={craft.model[selected].fill}
              style={{ width: "100%" }} onChange={(e) => decorate({ fill: e.target.value })}/>
          </label>
        </div>
        <label>
          Face label
          <input className="field" type="text" dir="auto" translate="no" maxLength={16} value={current?.text ?? ""}
            onChange={(e) => decorate({ text: e.target.value })}/>
        </label>
        <p className="hint">Pick a face on the cut pattern or by number. Short labels print larger. Reset the face to use the palette again.</p>
      </div>
    </Studio>
  );
}
