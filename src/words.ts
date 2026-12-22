// Names and phrases that depend on the model, in the visitor's language.
import type { Design, Model } from "@/engine/design";
import type { Words } from "@/engine/draw";
import { type Partners, pagesWith } from "@/engine/hit";
import type { PatternKind } from "@/engine/patterns";
import type { GuideWords } from "@/engine/print";
import type { PaperName } from "@/engine/sheets";
import { type ShapeRef, shapeOf } from "@/engine/solids";
import { locale, plural, rtl, t } from "@/i18n";

export function shapeName(shape: ShapeRef): string {
  if (shape.kind === "own") return shape.name || t("Own model");
  if (shape.kind === "shape") return t(shapeOf(shape.id)?.name ?? "Globe");
  return shape.kind === "rock" ? t("Rock {number}", { number: shape.seed }) : t("Gem {number}", { number: shape.seed });
}
export const titleOf = ({ title, shape }: Design): string => title || shapeName(shape);
/** For a name that shares a button with other words. */
export const briefly = (name: string): string => ([...name].length > 26 ? `${[...name].slice(0, 24).join("").trimEnd()}…` : name);

export const patternNames: Record<PatternKind, string> = { plain: "Plain", stripes: "Stripes", dots: "Dots", stars: "Stars", checks: "Checks", world: "World map" };
export const paperLabels: Record<PaperName, string> = { A4: "A4", Letter: "US Letter", A3: "A3", Full: "Full size" };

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
});

/** What to do in one step of the guide, counted from 0. */
export function stepText({ net }: Pick<Model, "net">, index: number): string {
  const { seam, folds, joins } = net.steps[index];
  const { number } = net.seams[seam];
  if (joins === "parts") return t("Join two parts: glue the two edges with the number {number}.", { number });
  if (!folds.length) return t("Nothing to fold: glue the two edges with the number {number}.", { number });
  return plural(folds.length, "Fold {count} line, then glue the two edges with the number {number}.", "Fold {count} lines, then glue the two edges with the number {number}.", { number });
}

export const guideWords = (model: Model): GuideWords => ({
  heading: t("Gluing guide: {title}", { title: titleOf(model.design) }),
  before: t("Cut along the solid lines, score the dashed ones and fold them all once. Then glue one edge after the other."),
  step: (index) => stepText(model, index),
  page: (number, count) => t("Page {number} of {count}", { number, count }),
  rtl: rtl(),
});

const oneDecimal = (value: number): string => value.toLocaleString(locale(), { maximumFractionDigits: 1 });
/** What the workshop says about an edge, in whole sentences. */
export function edgeText(model: Model, { kind, number, ends, angle, length }: Partners): string[] {
  const long = oneDecimal(length);
  if (kind === "rim") return [t("This edge is {length} mm long and stays open.", { length: long })];
  const degrees = Math.round((Math.abs(angle) * 180) / Math.PI);
  const bend = degrees < 1 ? t("It stays flat.") : angle > 0 ? t("Fold it {angle}° away from you.", { angle: degrees }) : t("Fold it {angle}° towards you.", { angle: degrees });
  if (kind === "fold") return [t("This fold is {length} mm long.", { length: long }), bend];
  const said = [t("Edge {number} is {length} mm long.", { number: number ?? 0, length: long }), bend];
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
