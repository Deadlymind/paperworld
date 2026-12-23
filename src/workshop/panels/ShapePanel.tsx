"use client";
import { Dices, FolderOpen, RefreshCw } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { type Design, withShape } from "@/engine/design";
import { detail as amounts, type OwnShape, reduced, tip, trianglesIn } from "@/engine/own";
import { ModelError } from "@/engine/skin";
import { biggestSeed, grown, type ShapeRef, shapeOf, shapes, solidFor } from "@/engine/solids";
import { plural, t } from "@/i18n";
import { toast } from "@/kit";
import { Figure } from "@/paper/Figure";
import { NumberField } from "@/paper/NumberField";
import { Slider } from "@/paper/Slider";
import { useLocale } from "@/use-locale";
import { briefly, shapeName } from "@/words";
import type { Work } from "../useWork";

const nameOf = (shape: ShapeRef): string => (shape.kind === "shape" ? shape.id : shape.kind);
const groups: readonly { title: string; items: readonly ShapeRef[] }[] = [
  { title: "Things", items: shapes.filter(({ group }) => group === "things").map(({ id }) => ({ kind: "shape", id })) },
  { title: "Solids", items: shapes.filter(({ group }) => group === "solids").map(({ id }) => ({ kind: "shape", id })) },
];
/** What the rows of a number look like until the visitor picks one. */
const samples: readonly ShapeRef[] = [
  { kind: "rock", seed: 4711, detail: 14 },
  { kind: "gem", seed: 27, detail: 7 },
];

/** Same papers and pattern, one size for all, so that a new height leaves the pictures alone. */
const usePlain = ({ papers, pattern, shape }: Design): Design =>
  useMemo(() => ({ shape, papers, pattern, height: 90, faces: {}, tab: 0, numbers: false, folds: false, lowInk: false, paper: "A4", split: true, guide: false }), [shape, papers, pattern]);

const Item = memo(function Item({ design, shape, chosen, name, onChoose }: { design: Design; shape: ShapeRef; chosen: boolean; name: string; onChoose: (shape: ShapeRef) => void }) {
  const shown = useMemo(() => withShape(design, shape), [design, shape]);
  return (
    <li>
      <button type="button" aria-pressed={chosen} onClick={() => onChoose(shape)}>
        <Figure design={shown} shadow={false} />
        <span data-user-content={shape.kind === "own" || undefined}>{name}</span>
      </button>
    </li>
  );
});

function Sides({ shape, change }: { shape: Extract<ShapeRef, { kind: "shape" }>; change: Work["change"] }) {
  const recipe = shapeOf(shape.id);
  if (!recipe?.sides) return null;
  const [usual, fewest, most] = recipe.sides;
  return <Slider label={shape.id === "star" ? "Points" : "Sides"} value={shape.sides ?? usual} low={fewest} high={most} onChange={(sides) => change((now) => withShape(now, { ...shape, sides }), "sides")} />;
}

function Grown({ shape, change }: { shape: Extract<ShapeRef, { kind: "rock" | "gem" }>; change: Work["change"] }) {
  const { fewest, most } = grown[shape.kind];
  const put = (part: { seed?: number; detail?: number }, label?: string) => change((now) => withShape(now, { ...shape, ...part }), label);
  return (
    <>
      <div className="grown-number">
        <span id="grown-number">Number</span>
        <NumberField label="Number" value={shape.seed} low={1} high={biggestSeed} onChange={(seed) => put({ seed: Math.round(seed) }, "seed")} />
        <button type="button" className="quiet-button" onClick={() => put({ seed: 1 + Math.floor(Math.random() * biggestSeed) })}>
          <Dices size={20} strokeWidth={2} aria-hidden="true" />
          <span>Roll another</span>
        </button>
      </div>
      <Slider label={shape.kind === "rock" ? "Corners" : "Sides"} value={shape.detail} low={fewest} high={most} onChange={(detail) => put({ detail }, "detail")} />
    </>
  );
}

function Own({ shape, change }: { shape: OwnShape; change: Work["change"] }) {
  const most = trianglesIn(shape.base);
  const now = trianglesIn(shape.mesh);
  // The slider follows the finger at once, though the model needs a moment.
  const [wanted, setWanted] = useState<{ base: OwnShape["base"]; amount: number } | null>(null);
  const amount = wanted?.base === shape.base ? wanted.amount : now;
  const faces = solidFor(shape).faces.length;
  const lay = (way: "forwards" | "sideways") => {
    try {
      const next = tip(shape, way);
      change((before) => ({ ...before, shape: next }));
    } catch (error) {
      if (!(error instanceof ModelError)) throw error;
      toast.error(t("{name} cannot be laid on this side", { name: shapeName(shape) }), { description: t(error.message, error.values) });
    }
  };
  return (
    <>
      {most > amounts.fewest ? (
        <Slider
          label="Detail"
          value={amount}
          low={amounts.fewest}
          high={most}
          onChange={(next) => {
            setWanted({ base: shape.base, amount: next });
            change((before) => (before.shape.kind === "own" && before.shape.base === shape.base ? withShape(before, { ...before.shape, mesh: reduced(shape.base, next) }) : before), "detail");
          }}
        >
          <output className="slide-output">{plural(faces, "{count} face", "{count} faces")}</output>
        </Slider>
      ) : null}
      <div className="tips">
        <button type="button" className="quiet-button" onClick={() => lay("forwards")}>
          <RefreshCw size={18} strokeWidth={2} aria-hidden="true" />
          <span>Tip forwards</span>
        </button>
        <button type="button" className="quiet-button" onClick={() => lay("sideways")}>
          <RefreshCw size={18} strokeWidth={2} aria-hidden="true" />
          <span>Tip sideways</span>
        </button>
      </div>
    </>
  );
}

export function ShapePanel({ work, onPick }: { work: Work; onPick: () => void }) {
  useLocale();
  const { design, change } = work;
  const { shape } = design;
  const plain = usePlain(design);
  const choose = useMemo(() => (next: ShapeRef) => change((now) => (nameOf(now.shape) === nameOf(next) ? now : withShape(now, next))), [change]);
  const options = shape.kind !== "shape" || shapeOf(shape.id)?.sides;
  const yours = (
    <section key="own" className="group">
      <h3>Your own model</h3>
      {shape.kind === "own" ? (
        <ul className="shapes">
          <Item design={plain} shape={shape} chosen name={briefly(shapeName(shape))} onChoose={choose} />
        </ul>
      ) : (
        <p className="hint">STL and OBJ files of up to 60 MB. Dents, holes and open sides are fine.</p>
      )}
      <button type="button" className="button button-ink wide" onClick={onPick}>
        <FolderOpen size={20} strokeWidth={2} aria-hidden="true" />
        Open STL or OBJ
      </button>
    </section>
  );
  return (
    <>
      <div className="panel-scroll">
        {shape.kind === "own" ? yours : null}
        {groups.map(({ title, items }) => (
          <section key={title} className="group">
            <h3>{title}</h3>
            <ul className="shapes">
              {items.map((item) => (
                <Item key={nameOf(item)} design={plain} shape={nameOf(item) === nameOf(shape) ? shape : item} chosen={nameOf(item) === nameOf(shape)} name={shapeName(item)} onChoose={choose} />
              ))}
            </ul>
          </section>
        ))}
        <section className="group">
          <h3>Grown from a number</h3>
          <ul className="shapes">
            {samples.map((item) => (
              <Item key={nameOf(item)} design={plain} shape={item.kind === shape.kind ? shape : item} chosen={item.kind === shape.kind} name={item.kind === "rock" ? "Rock" : "Gem"} onChoose={choose} />
            ))}
          </ul>
        </section>
        {shape.kind === "own" ? null : yours}
      </div>
      {options ? (
        <section className="panel-foot" aria-label={shapeName(shape)}>
          {shape.kind === "shape" ? <Sides shape={shape} change={change} /> : shape.kind === "own" ? <Own shape={shape} change={change} /> : <Grown shape={shape} change={change} />}
        </section>
      ) : null}
    </>
  );
}
