// Names and phrases that depend on the model, in the visitor's language.
import type { Words } from "@/engine/draw";
import type { PatternKind } from "@/engine/patterns";
import type { PaperName } from "@/engine/sheets";
import { type ShapeRef, shapeOf } from "@/engine/solids";
import { plural, t } from "@/i18n";

export function shapeName(shape: ShapeRef): string {
  if (shape.kind === "own") return shape.name || t("Own model");
  if (shape.kind === "rock") return t("Rock {number}", { number: shape.seed });
  if (shape.kind === "gem") return t("Gem {number}", { number: shape.seed });
  return t(shapeOf(shape.id)?.name ?? "Globe");
}

export const patternNames: Record<PatternKind, string> = { plain: "Plain", stripes: "Stripes", dots: "Dots", stars: "Stars", checks: "Checks", world: "World map" };
export const paperLabels: Record<PaperName, string> = { A4: "A4", Letter: "US Letter", A3: "A3", Full: "Full size" };

export const sheetWords = (title: string): Words => ({
  title,
  cut: t("Cut"),
  away: t("Fold away from you"),
  towards: t("Fold towards you"),
  glue: t("Glue"),
  ruler: t("Print at 100 %: this line is 50 mm long"),
  sheet: (number, count) => t("Sheet {number} of {count}", { number, count }),
});

/** "3 sheets of A4" */
export function sheetCount(count: number, paper: PaperName): string {
  if (paper === "Full") return t("One sheet in full size");
  return plural(count, "{count} sheet of {paper}", "{count} sheets of {paper}", { paper: t(paperLabels[paper]) });
}
export const usedPaper = (use: number): string => t("{share} % of the paper used", { share: Math.round(use * 100) });
