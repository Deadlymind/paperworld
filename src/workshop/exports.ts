// The model as files. What a format needs is loaded when somebody asks for it.
import type { Model } from "@/engine/design";
import type { Mark } from "@/engine/draw";
import { outlineOf } from "@/engine/patterns";
import { sceneMarks } from "@/engine/picture";
import { guidePages, sheetPages } from "@/engine/print";
import type { View } from "@/engine/scene";
import { tableScene } from "@/engine/table";
import { boxOf } from "@/engine/vec";
import { t } from "@/i18n";
import { fileName } from "@/kit";
import { guideWords, sheetWords, titleOf } from "@/words";

/** How the model stands on the table right now. */
export type Pose = { open: number; apart: number; view: View };
export type Format = "pdf" | "svg" | "png" | "cutout" | "stl" | "obj";

export const formats: Record<Format, { title: string; about: string; ending: string; type: string }> = {
  pdf: { title: "Download PDF", about: "To print later or to pass on", ending: "pdf", type: "application/pdf" },
  svg: { title: "Download SVG", about: "For cutting machines, with cuts and folds on layers of their own", ending: "svg", type: "image/svg+xml" },
  png: { title: "Download picture", about: "The model as it stands on the table, as PNG", ending: "png", type: "image/png" },
  cutout: { title: "Download picture without background", about: "Only the model, as PNG", ending: "png", type: "image/png" },
  stl: { title: "Download STL", about: "For 3D printing", ending: "stl", type: "model/stl" },
  obj: { title: "Download OBJ", about: "For 3D programs", ending: "obj", type: "model/obj" },
};

/** The sheets, and the gluing guide behind them when it is wanted. */
export function printedPages(model: Model) {
  const sheets = sheetPages(model, sheetWords(titleOf(model.design)));
  return model.design.guide ? [...sheets, ...guidePages(model, guideWords(model))] : sheets;
}

async function picture(model: Model, { open, apart, view }: Pose, onTable: boolean): Promise<Blob> {
  const { pictureOf } = await import("./canvas");
  const scene = tableScene(model, { open, apart, view, climb: true, turned: 0 });
  const style = getComputedStyle(document.documentElement);
  const shadow: Mark = { kind: "path", layer: "note", d: scene.cast.map(outlineOf).join(""), fill: style.getPropertyValue("--cast").trim() || "#00000030" };
  const box = boxOf([...scene.seen.flatMap(({ shape }) => shape), ...(onTable ? scene.cast.flat() : [])]);
  const rim = Math.max(box.w, box.h) * (onTable ? 0.09 : 0.02);
  const marks = sceneMarks(model, scene.seen, { numbers: model.design.numbers });
  return pictureOf(onTable ? [shadow, ...marks] : marks, { x: box.x - rim, y: box.y - rim, w: box.w + rim * 2, h: box.h + rim * 2 }, 2400, onTable ? getComputedStyle(document.body).backgroundColor : null);
}

async function contentOf(format: Format, model: Model, pose: Pose): Promise<BlobPart> {
  const { design, solid } = model;
  const title = titleOf(design);
  if (format === "pdf") {
    const [{ pdfFile }, { stamperFor, fontReady }] = await Promise.all([import("@/engine/pdf"), import("./canvas")]);
    await fontReady();
    return pdfFile(printedPages(model), title, stamperFor());
  }
  if (format === "svg") {
    const { svgFile } = await import("@/engine/svg");
    return svgFile(sheetPages(model, sheetWords(title)), title, t("Paper model in real size. Cut along the solid lines, fold along the dashed ones."), { colour: t("Colours"), fold: t("Fold lines"), cut: t("Cutting lines"), note: t("Notes") });
  }
  if (format === "png" || format === "cutout") return picture(model, pose, format === "png");
  const { writeOBJ, writeSTL } = await import("@/engine/files");
  return format === "stl" ? writeSTL(solid, design.height) : writeOBJ(solid, design.height, title);
}

export async function fileOf(format: Format, model: Model, pose: Pose): Promise<File> {
  const { ending, type } = formats[format];
  return new File([await contentOf(format, model, pose)], fileName(titleOf(model.design), ending, "paper-model"), { type });
}
