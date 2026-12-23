import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { expect, it } from "vitest";
import { build, firstDesign, type Model, withShape } from "./design";
import { pageMarks, type Words } from "./draw";
import { far } from "./exact";
import { pathToPdf, pdfFile } from "./pdf";

const words: Words = { title: "Globe", cut: "Cut", away: "Away", towards: "Towards", glue: "Glue", ruler: "50 mm", sheet: (number, count) => `${number}/${count}`, joint: (letter, sheet) => `${letter}/${sheet}` };
const point = 72 / 25.4;

it("writes a PDF that others can read, one page for each sheet, in real size", async () => {
  const model = build({ ...firstDesign, height: 190, faces: { 3: { text: "Grüße" } } });
  const { pages } = model.layout;
  const asked: string[] = [];
  const bytes = await pdfFile(
    pages.map((page, index) => ({ w: page.w, h: page.h, marks: pageMarks(model, index, words) })),
    "Weltkugel – 紙",
    (text, size) => {
      asked.push(text);
      return { columns: 8, rows: 2, bits: new Uint8Array([255, 129]), x: 0, y: -size, w: size, h: size, advance: size };
    },
  );
  const file = await PDFDocument.load(bytes);
  expect(file.getTitle()).toBe("Weltkugel – 紙");
  expect(file.getPageCount()).toBe(pages.length);
  expect(pages.length).toBeGreaterThan(1);
  file.getPages().forEach((page, index) => {
    expect(page.getWidth()).toBeCloseTo(pages[index].w * point, 2);
    expect(page.getHeight()).toBeCloseTo(pages[index].h * point, 2);
    const stream = page.node.Contents();
    expect(stream).toBeInstanceOf(PDFRawStream);
    const content = new TextDecoder().decode(decodePDFRawStream(stream as PDFRawStream).decode());
    expect(content).not.toMatch(/NaN|Infinity|undefined/);
    // Outlines, not a picture of the page.
    expect(content.match(/ l$/gm)?.length ?? 0).toBeGreaterThan(50);
    expect(content.match(/^q$/gm)?.length).toBe(content.match(/^Q$/gm)?.length);
  });
  // The printer must not scale the pages.
  expect(file.catalog.get(PDFName.of("ViewerPreferences"))?.toString()).toContain("/PrintScaling /None");
  // Words are stencilled in the visitor's own font, seam numbers are text.
  expect(asked).toContain("Grüße");
  expect(asked.some((text) => /^\d+$/.test(text))).toBe(false);
});

/** What is written on every page of the file, one command to a line. */
async function contentsOf(model: Model): Promise<string[]> {
  const { pages } = model.layout;
  const bytes = await pdfFile(pages.map((page, index) => ({ w: page.w, h: page.h, marks: pageMarks(model, index, words) })), "Test", () => undefined);
  const file = await PDFDocument.load(bytes);
  return file.getPages().map((page) => new TextDecoder().decode(decodePDFRawStream(page.node.Contents() as PDFRawStream).decode()));
}

it("prints 50 mm as 50 mm on every paper", async () => {
  for (const paper of ["A4", "Letter", "A3", "Full"] as const) {
    const [content] = await contentsOf(build({ ...firstDesign, paper }));
    const [across, down] = content.match(/^([\d.]+) 0 0 -([\d.]+) 0 [\d.]+ cm\n/)?.slice(1).map(Number) ?? [];
    expect(down).toBe(across);
    const [from, to] = content.match(/^([\d.]+) ([\d.]+) m\n([\d.]+) \2 l\n\1 [\d.]+ m\n/m)?.filter((_, i) => i === 1 || i === 3).map(Number) ?? [];
    // An inch has 25.4 mm and 72 points.
    expect(((to - from) * across * 25.4) / 72).toBeCloseTo(50, 2);
  }
});

it("keeps every edge as long as it is, where a part lies turned on its sheet as well", async () => {
  const contents = await contentsOf(build({ ...withShape(firstDesign, { kind: "shape", id: "whale" }), height: 200 }));
  const turned = contents.flatMap((content) => [...content.matchAll(/^q\n([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) [-\d.]+ [-\d.]+ cm$/gm)].map((found) => found.slice(1, 5).map(Number)));
  expect(turned.some(([a, b]) => Math.abs(a) > 0.01 && Math.abs(b) > 0.01)).toBe(true);
  // Sheets are 300 mm long, so this is a hundredth of a millimetre from one end to the other.
  for (const [a, b, c, d] of turned) for (const long of [far(a, b), far(c, d)]) expect(Math.abs(long - 1)).toBeLessThan(3e-5);
});

it("translates every path command that the drawings use", () => {
  expect(pathToPdf("M1 2L3 4L5 2Z")).toBe("1 2 m\n3 4 l\n5 2 l\nh");
  expect(pathToPdf("M8 283h50M8 281V283")).toBe("8 283 m\n58 283 l\n8 281 m\n8 283 l");
  expect(pathToPdf("M10 10l1.6-2.2h5l1.6 2.2Z")).toBe("10 10 m\n11.6 7.8 l\n16.6 7.8 l\n18.2 10 l\nh");
  // A dot made of two half circles ends where it began and is as high as it is wide.
  const dot = pathToPdf("M4 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0Z");
  expect(dot.match(/c$/gm)).toHaveLength(4);
  const ends = [...dot.matchAll(/([\d.-]+) ([\d.-]+) c$/gm)].map(([, x, y]) => [Number(x), Number(y)]);
  expect(ends).toEqual([[5, 6], [6, 5], [5, 4], [4, 5]]);
});

it("keeps the colours of an emoji", async () => {
  const model = build({ ...firstDesign, faces: { 3: { text: "🐋" } } });
  const [page] = model.layout.pages;
  const bytes = await pdfFile([{ w: page.w, h: page.h, marks: pageMarks(model, 0, words) }], "Whale", (text, size) => {
    const place = { columns: 2, rows: 1, x: 0, y: -size, w: size, h: size, advance: size };
    return text === "🐋" ? { ...place, bits: new Uint8Array(0), picture: { colours: new Uint8Array([1, 2, 3, 4, 5, 6]), cover: new Uint8Array([255, 128]) } } : { ...place, bits: new Uint8Array([192]) };
  });
  const file = await PDFDocument.load(bytes);
  const pictures = file.context.enumerateIndirectObjects().flatMap(([, object]) => (object instanceof PDFRawStream && object.dict.get(PDFName.of("SMask")) ? [object] : []));
  expect(pictures).toHaveLength(1);
  expect([...decodePDFRawStream(pictures[0]).decode()]).toEqual([1, 2, 3, 4, 5, 6]);
  expect(pictures[0].dict.get(PDFName.of("ColorSpace"))?.toString()).toBe("/DeviceRGB");
});
