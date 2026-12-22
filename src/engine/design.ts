// Everything the visitor decides about a model, and what follows from it.
import { blend, contrast, inkOn, isHex, partner } from "./colour";
import { finished, type Frame, pose } from "./fold";
import type { Mesh, Solid } from "./mesh";
import { centreOf, levelOf, type Pattern, patternKinds, patternOn, patternSizes, roomAt, usualSize } from "./patterns";
import { type Layout, layOut, type PaperName, paperNames } from "./sheets";
import { biggestSeed, grown, papersFor, type ShapeRef, shapeOf, solidFor } from "./solids";
import type { Net } from "./unfold";
import { clamp, contains, type Matrix, type Point } from "./vec";

export type Papers = readonly [string, string, string, string];
/** What a single face has of its own. */
export type Skin = { fill?: string; pattern?: Pattern; text?: string };
export type Design = {
  shape: ShapeRef;
  /** Finished height in millimetres. */
  height: number;
  papers: Papers;
  pattern: Pattern;
  faces: Readonly<Record<number, Skin>>;
  /** Width of the glue tabs in millimetres, 0 for none. */
  tab: number;
  numbers: boolean;
  folds: boolean;
  /** Outlines only, to save ink. */
  lowInk: boolean;
  paper: PaperName;
  /** True: cut the net into parts that fit on one sheet each. False: tape sheets together. */
  split: boolean;
};

export const limits = { height: [30, 300], tab: [0, 12], text: 16 } as const;

export const palettes: readonly { id: string; name: string; papers: Papers }[] = [
  { id: "craft", name: "Coloured paper", papers: ["#e4462a", "#ffc629", "#2e9e6b", "#6b3fa0"] },
  { id: "sunset", name: "Sunset", papers: ["#d53e34", "#ee7650", "#ffd693", "#f5ab61"] },
  { id: "marine", name: "Marine", papers: ["#1a4577", "#98ded6", "#418eb3", "#5fc7cf"] },
  { id: "canopy", name: "Canopy", papers: ["#8eaf79", "#39725a", "#dce4a4", "#87b49d"] },
  { id: "dusk", name: "Dusk", papers: ["#58419c", "#ac8ddd", "#fba19a", "#d5bdf9"] },
  { id: "porcelain", name: "Porcelain", papers: ["#ffffff", "#ffffff", "#ffffff", "#ffffff"] },
];

export const firstDesign: Design = {
  shape: { kind: "shape", id: "globe" },
  height: 90,
  papers: palettes[0].papers,
  pattern: { kind: "world", size: usualSize.world, colour: null },
  faces: {},
  tab: 6,
  numbers: true,
  folds: true,
  lowInk: false,
  paper: "A4",
  split: true,
};

/** The pattern a shape comes with. */
export const dressOf = (shape: ShapeRef): Pattern => {
  const kind = (shape.kind === "shape" ? shapeOf(shape.id)?.dress : undefined) ?? "plain";
  return { kind, size: usualSize[kind], colour: null };
};
const samePattern = (a: Pattern, b: Pattern) => a.kind === b.kind && a.size === b.size && a.colour === b.colour;

/** Another shape in the same papers. Its pattern comes along unless the last one only wore its own. */
export function withShape(design: Design, shape: ShapeRef): Design {
  const same = design.shape.kind === "shape" && shape.kind === "shape" && design.shape.id === shape.id;
  const wornIn = samePattern(design.pattern, dressOf(design.shape));
  return { ...design, shape, faces: {}, pattern: wornIn && !same ? dressOf(shape) : design.pattern };
}

export type Label = { text: string; at: Matrix; size: number };
export type FaceArt = { fill: string; pattern: { d: string; colour: string } | null; label: Label | null; /** For words and numbers on this paper. */ ink: string; /** For fold lines and seam numbers: visible, but quiet. */ faint: string };
export type Model = {
  design: Design;
  solid: Solid;
  net: Net;
  layout: Layout;
  /** Where each face is in the finished model. */
  standing: Frame[];
  art: FaceArt[];
};

/** Remembers the last few answers of a function with an answer for every key. */
function memo<Value>(most: number) {
  const known = new Map<string, Value>();
  return (key: string, make: () => Value): Value => {
    const had = known.get(key);
    if (had !== undefined) {
      known.delete(key);
      known.set(key, had);
      return had;
    }
    const made = make();
    known.set(key, made);
    if (known.size > most) known.delete(known.keys().next().value as string);
    return made;
  };
}
const names = new WeakMap<object, number>();
let named = 0;
const nameOf = (thing: object): number => {
  const had = names.get(thing);
  if (had !== undefined) return had;
  named += 1;
  names.set(thing, named);
  return named;
};

const layouts = memo<Layout>(60);
const poses = new WeakMap<Net, Frame[]>();
const patternMemo = memo<string>(1200);

export function standingOf(solid: Solid, net: Net): Frame[] {
  const had = poses.get(net);
  if (had) return had;
  const made = pose(net, finished(solid, net), () => 1);
  poses.set(net, made);
  return made;
}

const usual: Record<number, Skin> = {};
export function build(design: Design): Model {
  const solid = solidFor(design.shape);
  const { height, tab, paper, split } = design;
  const layout = layouts(`${nameOf(solid)}/${height}/${tab}/${paper}/${split}`, () => layOut(solid, { height, tab, paper, split }));
  const { net } = layout;
  const standing = standingOf(solid, net);
  const slots = papersFor(design.shape, solid);
  const skins = design.faces ?? usual;
  const art = net.faces.map((face): FaceArt => {
    const own = skins[face.id] ?? {};
    const fill = own.fill ?? design.papers[slots[face.id]];
    const pattern = own.pattern ?? design.pattern;
    const d = pattern.kind === "plain" ? "" : patternMemo(`${nameOf(net)}/${face.id}/${pattern.kind}/${pattern.size}`, () => patternOn(face, standing[face.id], pattern, height));
    const chosen = pattern.colour ?? (contrast(fill, "#ffffff") > 1.35 ? "#ffffff" : partner(fill));
    const second = partner(fill);
    return {
      fill,
      pattern: d ? { d, colour: chosen } : null,
      label: own.text ? labelOn(face.poly, standing[face.id], own.text) : null,
      ink: inkOn(fill),
      faint: contrast(second, fill) < 1.7 ? blend(second, inkOn(fill), 0.5) : second,
    };
  });
  return { design, solid, net, layout, standing, art };
}

/** Rough width of a text in units of its size. Good enough to keep a word inside its face. */
export const widthOf = (text: string): number =>
  [...text].reduce((sum, letter) => sum + (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u{1f000}-\u{1faff}]/u.test(letter) ? 1.02 : /[ilj.,:;'|! ]/.test(letter) ? 0.32 : /[MWmw@%]/.test(letter) ? 0.86 : 0.58), 0);

/** Sets a word as large as it fits, upright on the standing model. */
function labelOn(poly: readonly Point[], standing: Frame, text: string): Label {
  const [c, s] = levelOf(standing);
  // The roomiest spot: the middle of most faces, but not of a crescent.
  let middle = centreOf(poly);
  if (!contains(poly, middle)) middle = poly.map((point, i): Point => centreOf([point, poly[(i + 1) % poly.length], poly[(i + 2) % poly.length]])).reduce((best, spot) => (contains(poly, spot) && (!contains(poly, best) || roomAt(poly, spot) > roomAt(poly, best)) ? spot : best), middle);
  const wide = Math.max(0.4, widthOf(text));
  const fits = (size: number): boolean => {
    const [w, h] = [(wide * size) / 2 + size * 0.15, size * 0.42];
    return ([[-w, -h], [w, -h], [w, h], [-w, h]] as const).every(([x, y]) => contains(poly, [middle[0] + x * c - y * s, middle[1] + x * s + y * c]));
  };
  let size = roomAt(poly, middle) * 1.3;
  while (size > 0.6 && !fits(size)) size *= 0.94;
  return { text, size, at: [c, s, -s, c, middle[0], middle[1]] };
}

// Reading a design back: from a draft, a link, or an older version of the app.
const numberIn = (value: unknown, low: number, high: number, usual: number): number => (typeof value === "number" && Number.isFinite(value) ? clamp(value, low, high) : usual);
const flag = (value: unknown, usual: boolean): boolean => (typeof value === "boolean" ? value : usual);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
/** Whole letters only, and nothing that would break a file. */
export const cleanText = (text: string): string => [...text.replace(/\p{C}/gu, "")].slice(0, limits.text).join("");

function cleanPattern(value: unknown, usual: Pattern): Pattern {
  const { kind, size, colour } = record(value);
  if (!patternKinds.includes(kind as Pattern["kind"])) return usual;
  return { kind: kind as Pattern["kind"], size: numberIn(size, patternSizes.smallest, patternSizes.largest, usualSize[kind as Pattern["kind"]]), colour: isHex(colour) ? colour.toLowerCase() : null };
}

function cleanShape(value: unknown): ShapeRef {
  const { kind, id, sides, seed, detail, name, mesh } = record(value);
  if (kind === "rock" || kind === "gem") return { kind, seed: Math.round(numberIn(seed, 1, biggestSeed, 1)), detail: Math.round(numberIn(detail, grown[kind].fewest, grown[kind].most, grown[kind].usual)) };
  if (kind === "own" && mesh && typeof mesh === "object") return { kind, name: typeof name === "string" ? name.slice(0, 80) : "", mesh: mesh as Mesh };
  const recipe = typeof id === "string" ? shapeOf(id) : undefined;
  if (!recipe) return firstDesign.shape;
  return recipe.sides && typeof sides === "number" ? { kind: "shape", id: recipe.id, sides: Math.round(numberIn(sides, recipe.sides[1], recipe.sides[2], recipe.sides[0])) } : { kind: "shape", id: recipe.id };
}

/** A safe design from anything. Throws only when an own model in it cannot be folded. */
export function cleanDesign(value: unknown): Design {
  const from = record(value);
  const shape = cleanShape(from.shape);
  const count = solidFor(shape).faces.length;
  const papers = Array.isArray(from.papers) && from.papers.length === 4 && from.papers.every(isHex) ? (from.papers.map((paper) => paper.toLowerCase()) as unknown as Papers) : firstDesign.papers;
  const faces: Record<number, Skin> = {};
  for (const [key, skin] of Object.entries(record(from.faces))) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 0 || id >= count) continue;
    const { fill, pattern, text } = record(skin);
    const own: Skin = {};
    if (isHex(fill)) own.fill = fill.toLowerCase();
    if (pattern) own.pattern = cleanPattern(pattern, firstDesign.pattern);
    if (typeof text === "string" && cleanText(text).trim()) own.text = cleanText(text);
    if (Object.keys(own).length) faces[id] = own;
  }
  return {
    shape,
    height: numberIn(from.height, limits.height[0], limits.height[1], firstDesign.height),
    papers,
    pattern: cleanPattern(from.pattern, { kind: "plain", size: usualSize.plain, colour: null }),
    faces,
    tab: numberIn(from.tab, limits.tab[0], limits.tab[1], firstDesign.tab),
    numbers: flag(from.numbers, true),
    folds: flag(from.folds, true),
    lowInk: flag(from.lowInk, false),
    paper: paperNames.includes(from.paper as PaperName) ? (from.paper as PaperName) : firstDesign.paper,
    split: flag(from.split, true),
  };
}

const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** Text for the address bar: only letters, digits, - and _. */
export function toCode(design: Design): string | undefined {
  // An own model is too large for an address.
  if (design.shape.kind === "own") return undefined;
  const bytes = new TextEncoder().encode(JSON.stringify(design));
  let code = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const chunk = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    for (let k = 0; k < Math.min(4, bytes.length - i + 1); k += 1) code += letters[(chunk >> (18 - 6 * k)) & 63];
  }
  return code;
}
export function fromCode(code: string): Design | undefined {
  try {
    const bytes: number[] = [];
    for (let i = 0; i < code.length; i += 4) {
      const values = [...code.slice(i, i + 4)].map((letter) => letters.indexOf(letter));
      if (values.length < 2 || values.includes(-1)) return undefined;
      const chunk = (values[0] << 18) | (values[1] << 12) | ((values[2] ?? 0) << 6) | (values[3] ?? 0);
      bytes.push((chunk >> 16) & 255);
      if (values.length > 2) bytes.push((chunk >> 8) & 255);
      if (values.length > 3) bytes.push(chunk & 255);
    }
    const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes)));
    if (!value || typeof value !== "object" || record(record(value).shape).kind === "own") return undefined;
    return cleanDesign(value);
  } catch {
    return undefined;
  }
}
