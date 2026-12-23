// Everything the visitor decides about a model, and what follows from it.
import { blend, contrast, inkOn, isHex, partner } from "./colour";
import { far } from "./exact";
import { finished, type Frame, pose } from "./fold";
import type { Solid } from "./mesh";
import { centreOf, levelOf, outlineOf, type Pattern, patternKinds, patternOn, patternSizes, roomAt, usualSize } from "./patterns";
import { type Layout, layOut, type Making, type PaperName, paperNames } from "./sheets";
import type { Mesh } from "./skin";
import { biggestSeed, grown, papersFor, type ShapeRef, shapeOf, solidFor } from "./solids";
import { type Net, unfold } from "./unfold";
import { clamp, contains, type Matrix, type Point } from "./vec";

export type Papers = readonly [string, string, string, string];
/** What a single face has of its own. */
export type Skin = { fill?: string; pattern?: Pattern; text?: string };
export type Design = {
  shape: ShapeRef;
  /** Printed on the sheets in place of the name of the shape. */
  title?: string;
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
  /** Print the order of gluing after the sheets. */
  guide: boolean;
};

export const limits = { height: [30, 300], tab: [0, 12], text: 16, title: 60, /** For the names of files. */ name: 80 } as const;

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
  guide: false,
};

/** The pattern a shape comes with. */
export const dressOf = (shape: ShapeRef): Pattern => {
  const kind = (shape.kind === "shape" ? shapeOf(shape.id)?.dress : undefined) ?? "plain";
  return { kind, size: usualSize[kind], colour: null };
};
/** The same star with more points, the same rock with more corners, or the same file with fewer faces. */
export function sameKind(a: ShapeRef, b: ShapeRef): boolean {
  if (a.kind === "shape") return b.kind === "shape" && a.id === b.id;
  if (a.kind === "own") return b.kind === "own" && a.base === b.base;
  return (b.kind === "rock" || b.kind === "gem") && a.kind === b.kind && a.seed === b.seed;
}
const samePattern = (a: Pattern, b: Pattern) => a.kind === b.kind && a.size === b.size && a.colour === b.colour;

/** Another shape in the same papers. Its pattern comes along unless the last one only wore its own. */
export function withShape(design: Design, shape: ShapeRef): Design {
  const same = sameKind(design.shape, shape);
  const wornIn = samePattern(design.pattern, dressOf(design.shape));
  const { title, ...rest } = design;
  return { ...rest, ...(same && title ? { title } : {}), shape, faces: {}, pattern: wornIn && !same ? dressOf(shape) : design.pattern };
}

export type Label = { text: string; at: Matrix; size: number; /** The place it takes. A pattern leaves it free. */ room: string };
export type FaceArt = { fill: string; pattern: { d: string; colour: string } | null; label: Label | null; /** For words and numbers on this paper. */ ink: string; /** For fold lines and seam numbers: visible, but quiet. */ faint: string };
/** A coloured model without its sheets: all it takes to show it standing. */
export type Body = {
  design: Design;
  solid: Solid;
  net: Net;
  /** Where each face is in the finished model. */
  standing: Frame[];
  art: FaceArt[];
};
export type Model = Body & { layout: Layout };

/** Remembers the last few answers. */
function memory<Value>(most: number) {
  const known = new Map<string, Value>();
  const put = (key: string, value: Value): Value => {
    known.delete(key);
    known.set(key, value);
    if (known.size > most) known.delete(known.keys().next().value as string);
    return value;
  };
  return {
    put,
    peek: (key: string): Value | undefined => known.get(key),
    get: (key: string, make: () => Value): Value => put(key, known.get(key) ?? make()),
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

const layouts = memory<Layout>(60);
const poses = new WeakMap<Net, Frame[]>();
const drawn = memory<string>(1200);

export const makingOf = ({ height, tab, paper, split }: Design): Making => ({ height, tab, paper, split });
const layoutKey = ({ shape, height, tab, paper, split }: Design): string => `${nameOf(solidFor(shape))}/${height}/${tab}/${paper}/${split}`;
function knownLayout(design: Design): Layout | undefined {
  const known = layouts.peek(layoutKey(design));
  if (known) return layouts.put(layoutKey(design), known);
  // On one sheet and in one piece there is nothing to split, whatever the visitor prefers.
  const other = layouts.peek(layoutKey({ ...design, split: !design.split }));
  return other?.pages.length === 1 && other.net.parts.length === 1 ? other : undefined;
}
/** Whether the sheets for this design are known, so that building it takes no time. */
export const isLaidOut = (design: Design): boolean => knownLayout(design) !== undefined;
/** Takes over sheets that were worked out in a worker. */
export const keepLayout = (design: Design, layout: Layout): Layout => layouts.put(layoutKey(design), layout);

export function standingOf(solid: Solid, net: Net): Frame[] {
  const had = poses.get(net);
  if (had) return had;
  const made = pose(net, finished(solid, net), () => 1);
  poses.set(net, made);
  return made;
}

export const layoutOf = (design: Design): Layout => knownLayout(design) ?? keepLayout(design, layOut(solidFor(design.shape), makingOf(design)));

export function build(design: Design): Model {
  const layout = layoutOf(design);
  return { ...dressed(design, layout.net), layout };
}

const quick = memory<Net>(60);
/** For a picture of the finished model any net will do, so nobody has to look for the best one. */
export function bodyOf(design: Design): Body {
  if (isLaidOut(design)) return build(design);
  const solid = solidFor(design.shape);
  return dressed(design, quick.get(`${nameOf(solid)}/${design.height}`, () => unfold(solid, { height: design.height, tab: 0, plan: { root: 0, way: "star" } })));
}

function dressed(design: Design, net: Net): Body {
  const solid = solidFor(design.shape);
  const { height, faces } = design;
  const standing = standingOf(solid, net);
  const slots = papersFor(design.shape, solid);
  const art = net.faces.map((face): FaceArt => {
    const own = faces[face.id] ?? {};
    const fill = own.fill ?? design.papers[slots[face.id]];
    const pattern = own.pattern ?? design.pattern;
    const d = pattern.kind === "plain" ? "" : drawn.get(`${nameOf(net)}/${face.id}/${pattern.kind}/${pattern.size}`, () => patternOn(face, standing[face.id], pattern, height));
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
  return { design, solid, net, standing, art };
}

/** Rough width of a text in units of its size. Good enough to keep a word inside its face. */
export const widthOf = (text: string): number =>
  [...text].reduce((sum, letter) => sum + (/[\u2066-\u2069]/.test(letter) ? 0 : /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u{1f000}-\u{1faff}]/u.test(letter) ? 1.02 : /[ilj.,:;'|! ]/.test(letter) ? 0.32 : /[MWmw@%]/.test(letter) ? 0.86 : 0.58), 0);

/** Sets a word as large as it fits: level on the standing model, or along a narrow face where that makes it much larger. */
function labelOn(poly: readonly Point[], standing: Frame, text: string): Label {
  const level = levelOf(standing);
  // The roomiest spot: the middle of most faces, but not of a crescent.
  let middle = centreOf(poly);
  if (!contains(poly, middle)) middle = poly.map((point, i): Point => centreOf([point, poly[(i + 1) % poly.length], poly[(i + 2) % poly.length]])).reduce((best, spot) => (contains(poly, spot) && (!contains(poly, best) || roomAt(poly, spot) > roomAt(poly, best)) ? spot : best), middle);
  const wide = Math.max(0.4, widthOf(text));
  const written = ([c, s]: Point) => {
    const roomFor = (size: number): Point[] => {
      const [w, h] = [(wide * size) / 2 + size * 0.15, size * 0.46];
      return ([[-w, -h], [w, -h], [w, h], [-w, h]] as const).map(([x, y]): Point => [middle[0] + x * c - y * s, middle[1] + x * s + y * c]);
    };
    let size = roomAt(poly, middle) * 1.3;
    while (size > 0.6 && !roomFor(size).every((corner) => contains(poly, corner))) size *= 0.94;
    return { text, size, at: [c, s, -s, c, middle[0], middle[1]] as Matrix, room: outlineOf(roomFor(size)) };
  };
  const straight = written(level);
  let along = straight;
  for (const [i, a] of poly.entries()) {
    for (const from of [poly[(i + 1) % poly.length], middle]) {
      const long = far(a[0] - from[0], a[1] - from[1]);
      if (long < 1e-6) continue;
      const way: Point = [(a[0] - from[0]) / long, (a[1] - from[1]) / long];
      const across = way[0] * level[0] + way[1] * level[1];
      // Never upside down, and straight up rather than straight down.
      const turned = Math.abs(across) < 1e-9 ? way[0] * level[1] - way[1] * level[0] < 0 : across < 0;
      const one = written(turned ? [-way[0], -way[1]] : way);
      if (one.size > along.size) along = one;
    }
  }
  return along.size > straight.size * 1.6 ? along : straight;
}

// Reading a design back: from a draft, a link, or an older version of the app.
const numberIn = (value: unknown, low: number, high: number, usual: number): number => (typeof value === "number" && Number.isFinite(value) ? clamp(value, low, high) : usual);
const flag = (value: unknown, usual: boolean): boolean => (typeof value === "boolean" ? value : usual);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
/** Whole letters only, and nothing that would break a file. */
export const cleanText = (text: string, most: number = limits.text): string => [...text.replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}\u00ad\u2028-\u202e\u2066-\u2069\ufeff]/gu, "")].slice(0, most).join("");

function cleanPattern(value: unknown, usual: Pattern): Pattern {
  const { kind, size, colour } = record(value);
  if (!patternKinds.includes(kind as Pattern["kind"])) return usual;
  return { kind: kind as Pattern["kind"], size: numberIn(size, patternSizes.smallest, patternSizes.largest, usualSize[kind as Pattern["kind"]]), colour: isHex(colour) ? colour.toLowerCase() : null };
}

const isMesh = (value: unknown): value is Mesh => {
  const { points, faces } = record(value);
  return Array.isArray(points) && Array.isArray(faces) && points.every((point) => Array.isArray(point) && point.length === 3) && faces.every((face) => Array.isArray(face) && face.every((id) => Number.isInteger(id) && id >= 0 && id < points.length));
};

function cleanShape(value: unknown): ShapeRef {
  const { kind, id, sides, seed, detail, name, mesh, base } = record(value);
  if (kind === "rock" || kind === "gem") return { kind, seed: Math.round(numberIn(seed, 1, biggestSeed, 1)), detail: Math.round(numberIn(detail, grown[kind].fewest, grown[kind].most, grown[kind].usual)) };
  if (kind === "own" && isMesh(mesh)) return { kind, name: typeof name === "string" ? cleanText(name, limits.name) : "", mesh, base: isMesh(base) ? base : mesh };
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
  const title = typeof from.title === "string" ? cleanText(from.title, limits.title).trim() : "";
  return {
    shape,
    ...(title ? { title } : {}),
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
    guide: flag(from.guide, false),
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
