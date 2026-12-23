// Writes marks into a PDF: real outlines, real millimetres, nothing turned into pixels.
import type { Mark } from "./draw";
import { compose, type Matrix } from "./vec";

/** A text as a one-bit stencil, for letters that the built-in PDF font does not have. Sizes in millimetres. */
export type Stencil = {
  columns: number;
  rows: number;
  /** One bit for each dot, rows padded to whole bytes. */
  bits: Uint8Array;
  /** For emoji: three bytes of colour and one of cover for each dot, used instead of the bits. */
  picture?: { colours: Uint8Array; cover: Uint8Array };
  /** Place of the box relative to the start of the baseline. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Width of the text itself. */
  advance: number;
};
export type Stamper = (text: string, size: number) => Stencil | undefined;

const point = 72 / 25.4;
const num = (value: number): string => String(Math.round(value * 1000) / 1000);
const colour = (hex: string): string => [1, 3, 5].map((at) => num(Number.parseInt(hex.slice(at, at + 2), 16) / 255)).join(" ");
/** With more decimals: here a rounding grows with the distance on the paper, up to a tenth of a millimetre on a part that lies turned. */
const matrix = (at: Matrix): string => at.map((value) => String(Math.round(value * 1e5) / 1e5)).join(" ");

/** The path commands this app writes: M L l h V v Z and half circles. */
export function pathToPdf(d: string): string {
  const out: string[] = [];
  let [x, y, startX, startY] = [0, 0, 0, 0];
  for (const [, command, rest] of d.matchAll(/([MLlhvVaZ])([^MLlhvVaZ]*)/g)) {
    const values = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (command === "Z") {
      out.push("h");
      [x, y] = [startX, startY];
    } else if (command === "M") {
      [x, y] = values;
      [startX, startY] = [x, y];
      out.push(`${num(x)} ${num(y)} m`);
    } else if (command === "L") {
      for (let i = 0; i + 1 < values.length; i += 2) {
        [x, y] = [values[i], values[i + 1]];
        out.push(`${num(x)} ${num(y)} l`);
      }
    } else if (command === "l") {
      for (let i = 0; i + 1 < values.length; i += 2) {
        [x, y] = [x + values[i], y + values[i + 1]];
        out.push(`${num(x)} ${num(y)} l`);
      }
    } else if (command === "h" || command === "v" || command === "V") {
      if (command === "h") x += values[0];
      else y = command === "v" ? y + values[0] : values[0];
      out.push(`${num(x)} ${num(y)} l`);
    } else if (command === "a") {
      // Half a circle along the x axis, as two curves of a quarter each.
      const reach = values[5];
      const r = reach / 2;
      const k = r * 0.5523;
      // With the hands of the clock from left to right means over the top, where y is smaller.
      const up = values[4] ? -r : r;
      const lift = values[4] ? -k : k;
      out.push(`${num(x)} ${num(y + lift)} ${num(x + r - k)} ${num(y + up)} ${num(x + r)} ${num(y + up)} c`);
      out.push(`${num(x + r + k)} ${num(y + up)} ${num(x + reach)} ${num(y + lift)} ${num(x + reach)} ${num(y)} c`);
      x += reach;
    }
  }
  return out.join("\n");
}

type Stream = { head: string; data: Uint8Array };

export type PdfPage = { w: number; h: number; marks: readonly Mark[] };

/** Digits are the same width in Helvetica Bold. */
const digit = 0.556;

export async function pdfFile(pages: readonly PdfPage[], title: string, stamp: Stamper): Promise<Uint8Array<ArrayBuffer>> {
  const encoder = new TextEncoder();
  const objects: (string | Stream)[] = [];
  const add = (content: string | Stream): number => objects.push(content);
  const catalog = add("");
  const tree = add("");
  const info = add(`<< /Title ${textString(title)} /Creator (PaperWorld) /Producer (PaperWorld) >>`);
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const stamps = new Map<string, { id: number; name: string; stencil: Stencil } | null>();

  const kids: number[] = [];
  for (const { w, h, marks } of pages) {
    const used = new Map<string, number>();
    const out: string[] = [`${matrix([point, 0, 0, -point, 0, h * point])} cm`];
    const write = async (list: readonly Mark[]): Promise<void> => {
      for (const mark of list) {
        if (mark.kind === "group") {
          out.push("q");
          if (mark.clip) out.push(`${num(mark.clip.x)} ${num(mark.clip.y)} ${num(mark.clip.w)} ${num(mark.clip.h)} re W n`);
          out.push(`${matrix(mark.at)} cm`);
          await write(mark.marks);
          out.push("Q");
        } else if (mark.kind === "path") {
          if (mark.fill) out.push(`${colour(mark.fill)} rg`);
          if (mark.line) out.push(`${colour(mark.line)} RG ${num(mark.width ?? 0.2)} w 1 j ${mark.dash ? 0 : 1} J [${(mark.dash ?? []).map(num).join(" ")}] 0 d`);
          out.push(pathToPdf(mark.d), mark.fill && mark.line ? "B" : mark.fill ? "f" : "S");
        } else if (/^\d+$/.test(mark.text)) {
          const wide = mark.text.length * digit * mark.size;
          const back = mark.align === "middle" ? wide / 2 : mark.align === "end" ? wide : 0;
          const at = compose(mark.at, [1, 0, 0, -1, -back, 0]);
          out.push(`BT ${colour(mark.fill)} rg /F1 ${num(mark.size)} Tf ${matrix(at)} Tm (${mark.text}) Tj ET`);
        } else {
          const key = `${mark.text}/${mark.size.toFixed(2)}`;
          let known = stamps.get(key);
          if (known === undefined) {
            const stencil = stamp(mark.text, mark.size);
            if (stencil?.columns && stencil.rows) {
              const size = `/Type /XObject /Subtype /Image /Width ${stencil.columns} /Height ${stencil.rows}`;
              let id: number;
              if (stencil.picture) {
                const [cover, colours] = await Promise.all([squeeze(stencil.picture.cover), squeeze(stencil.picture.colours)]);
                const mask = add({ head: `${size} /ColorSpace /DeviceGray /BitsPerComponent 8${cover.filter}`, data: cover.data });
                id = add({ head: `${size} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${mask} 0 R${colours.filter}`, data: colours.data });
              } else {
                const { data, filter } = await squeeze(stencil.bits);
                id = add({ head: `${size} /ImageMask true /BitsPerComponent 1 /Decode [1 0]${filter}`, data });
              }
              known = { id, name: `T${id}`, stencil };
            } else known = null;
            stamps.set(key, known);
          }
          if (!known) continue;
          used.set(known.name, known.id);
          const { stencil } = known;
          const back = mark.align === "middle" ? stencil.advance / 2 : mark.align === "end" ? stencil.advance : 0;
          out.push(`q ${colour(mark.fill)} rg ${matrix(compose(mark.at, [stencil.w, 0, 0, -stencil.h, stencil.x - back, stencil.y + stencil.h]))} cm /${known.name} Do Q`);
        }
      }
    };
    await write(marks);
    const { data, filter } = await squeeze(encoder.encode(out.join("\n")));
    const content = add({ head: filter.trim(), data });
    const images = [...used].map(([name, id]) => `/${name} ${id} 0 R`).join(" ");
    kids.push(add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${num(w * point)} ${num(h * point)}] /Resources << /Font << /F1 ${font} 0 R >>${images ? ` /XObject << ${images} >>` : ""} >> /Contents ${content} 0 R >>`));
  }
  // Ask the printer dialog not to scale: a model printed at 97 % no longer fits its own measurements.
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R /ViewerPreferences << /PrintScaling /None >> >>`;
  objects[tree - 1] = `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(" ")}] /Count ${kids.length} >>`;

  const chunks: Uint8Array[] = [encoder.encode("%PDF-1.7\n"), new Uint8Array([37, 226, 227, 207, 211, 10])];
  let length = chunks[0].length + chunks[1].length;
  const push = (chunk: Uint8Array) => {
    chunks.push(chunk);
    length += chunk.length;
  };
  const places = objects.map((object, index) => {
    const at = length;
    if (typeof object === "string") push(encoder.encode(`${index + 1} 0 obj\n${object}\nendobj\n`));
    else {
      push(encoder.encode(`${index + 1} 0 obj\n<< ${object.head} /Length ${object.data.length} >>\nstream\n`));
      push(object.data);
      push(encoder.encode("\nendstream\nendobj\n"));
    }
    return at;
  });
  const table = length;
  push(encoder.encode(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${table}\n%%EOF\n`));
  const file = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    file.set(chunk, at);
    at += chunk.length;
  }
  return file;
}

/** Any text as UTF-16, which every PDF reader understands. */
const textString = (text: string): string => {
  let hex = "FEFF";
  for (let i = 0; i < text.length; i += 1) hex += text.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  return `<${hex}>`;
};

async function squeeze(data: Uint8Array): Promise<{ data: Uint8Array; filter: string }> {
  if (typeof CompressionStream === "undefined") return { data, filter: "" };
  const packed = new Blob([new Uint8Array(data)]).stream().pipeThrough(new CompressionStream("deflate"));
  return { data: new Uint8Array(await new Response(packed).arrayBuffer()), filter: " /Filter /FlateDecode" };
}
