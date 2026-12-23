// Names and phrases that depend on the model, in the visitor's language.
import type { Design, Model } from "@/engine/design";
import type { Words } from "@/engine/draw";
import { type Partners, pagesWith } from "@/engine/hit";
import type { PatternKind } from "@/engine/patterns";
import type { GuideWords } from "@/engine/print";
import type { PaperName } from "@/engine/sheets";
import { type ShapeRef, shapeOf } from "@/engine/solids";
import { bends } from "@/engine/unfold";
import { locale, plural, rtl, t } from "@/i18n";

export function shapeName(shape: ShapeRef): string {
  if (shape.kind === "own") return shape.name || t("Own model");
  if (shape.kind === "shape") return t(shapeOf(shape.id)?.name ?? "Globe");
  return shape.kind === "rock" ? t("Rock {number}", { number: shape.seed }) : t("Gem {number}", { number: shape.seed });
}
export const titleOf = ({ title, shape }: Design): string => title || shapeName(shape);
/** For a name that shares a button with other words. */
export const briefly = (name: string): string => ([...name].length > 24 ? `${[...name].slice(0, 22).join("").trimEnd()}…` : name);

export const patternNames: Record<PatternKind, string> = { plain: "Plain", stripes: "Stripes", dots: "Dots", stars: "Stars", checks: "Checks", world: "World map" };
export const paperLabels: Record<PaperName, string> = { A4: "A4", Letter: "US Letter", A3: "A3", Full: "Full size" };

/** A number as the language writes it, with one decimal at most and the digits that the sheets have too. */
export const written = (value: number): string => value.toLocaleString(`${locale()}-u-nu-latn`, { maximumFractionDigits: 1 });
/** Drawings always run from left to right, so a sentence that does not has to say so itself. */
export const sentence = (text: string): string => (rtl() ? `\u2067${text}\u2069` : text);

export const sheetWords = (title: string): Words => ({
  title,
  cut: sentence(t("Cut")),
  away: sentence(t("Fold away from you")),
  towards: sentence(t("Fold towards you")),
  glue: sentence(t("Glue")),
  ruler: sentence(t("Print at 100 %: this line is 50 mm long")),
  sheet: (number, count) => sentence(t("Sheet {number} of {count}", { number, count })),
  joint: (letter, sheet) => sentence(t("Cut along the dotted line and lay it on line {letter} of sheet {number}.", { letter, number: sheet })),
});

/** What to do in one step of the guide, counted from 0. */
export function stepText({ net }: Pick<Model, "net">, index: number): string {
  const { seam, folds, joins } = net.steps[index];
  const { number, tab } = net.seams[seam];
  // Where two faces lie flat side by side, there is no line to fold.
  const lines = folds.filter((fold) => bends(net.folds[fold])).length;
  if (!tab) {
    if (lines) return plural(lines, "Fold {count} line, then tape the two edges with the number {number} together.", "Fold {count} lines, then tape the two edges with the number {number} together.", { number });
    return joins === "parts" ? t("Join two parts: tape the two edges with the number {number} together.", { number }) : t("Nothing to fold: tape the two edges with the number {number} together.", { number });
  }
  if (lines) return plural(lines, "Fold {count} line, then glue the two edges with the number {number}.", "Fold {count} lines, then glue the two edges with the number {number}.", { number });
  return joins === "parts" ? t("Join two parts: glue the two edges with the number {number}.", { number }) : t("Nothing to fold: glue the two edges with the number {number}.", { number });
}
/** Whether a step needs tape, because no tab fits beside its edge or none is wanted. */
export const needsTape = ({ net }: Pick<Model, "net">, index: number): boolean => !net.seams[net.steps[index].seam].tab;

export const guideWords = (model: Model): GuideWords => ({
  heading: t("Gluing guide: {title}", { title: titleOf(model.design) }),
  before: t("Cut along the solid lines, score the dashed ones and fold them all once. Then glue one edge after the other."),
  step: (index) => stepText(model, index),
  page: (number, count) => t("Page {number} of {count}", { number, count }),
  rtl: rtl(),
});

/** What the workshop says about an edge, in whole sentences. */
export function edgeText(model: Model, { kind, number, ends, angle, length }: Partners): string[] {
  const long = written(length);
  if (kind === "rim") return [t("This edge is {length} mm long and stays open.", { length: long })];
  const degrees = Math.round((Math.abs(angle) * 180) / Math.PI);
  const bend = degrees < 1 ? t("It stays flat.") : angle > 0 ? t("Fold it {angle}° away from you.", { angle: degrees }) : t("Fold it {angle}° towards you.", { angle: degrees });
  if (kind === "fold") return [t("This fold is {length} mm long.", { length: long }), bend];
  const tab = model.net.seams.find((seam) => seam.number === number)?.tab;
  const said = [t("Edge {number} is {length} mm long.", { number: number ?? 0, length: long }), tab ? bend : t("It has no tab: close it with tape.")];
  if (model.layout.pages.length > 1) {
    const [first, second] = ends.map((end) => pagesWith(model, end)[0] ?? 0);
    said.push(first === second ? t("Both ends are on sheet {number}.", { number: first + 1 }) : t("Its two ends are on sheets {first} and {second}.", { first: first + 1, second: second + 1 }));
  }
  return said;
}

/** "3 sheets of A4" */
export function sheetCount(count: number, paper: PaperName): string {
  if (paper === "Full") return t("One sheet in full size");
  return plural(count, "{count} sheet of {paper}", "{count} sheets of {paper}", { paper: t(paperLabels[paper]) });
}
export const usedPaper = (use: number): string => t("{share} % of the paper used", { share: Math.round(use * 100) });
