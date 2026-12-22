// Marks on a canvas: letters for the PDF, and pictures of the model.
import type { Mark } from "@/engine/draw";
import type { Stamper } from "@/engine/pdf";

/** The typeface of the page, as the canvas wants to hear it. */
const family = (): string => getComputedStyle(document.body).fontFamily;
export const fontReady = (): Promise<unknown> => document.fonts.load(`700 40px ${family()}`).catch(() => undefined);

/** Dots in a millimetre at 600 dots per inch, which is as sharp as printers get. */
const fine = 600 / 25.4;
const widest = 4000;

/** Turns texts into stencils: the built-in fonts of PDF know neither this typeface nor most of the world's letters. */
export function stamperFor(): Stamper {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const type = family();
  return (text, size) => {
    if (!context) return undefined;
    context.font = `700 100px ${type}`;
    const wide = Math.max(1, context.measureText(text).width);
    const scale = Math.min(fine, (widest * 100) / (wide * size));
    const set = () => {
      context.font = `700 ${size * scale}px ${type}`;
      context.fillStyle = "#000";
    };
    set();
    const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down, width } = context.measureText(text);
    const [x, y] = [Math.ceil(left) + 2, Math.ceil(up) + 2];
    const [columns, rows] = [x + Math.ceil(right) + 2, y + Math.ceil(down) + 2];
    if (columns < 5 || rows < 5) return undefined;
    // A new size empties the canvas and forgets the typeface.
    canvas.width = columns;
    canvas.height = rows;
    set();
    context.fillText(text, x, y);
    const { data } = context.getImageData(0, 0, columns, rows);
    const place = { columns, rows, x: -x / scale, y: -y / scale, w: columns / scale, h: rows / scale, advance: width / scale };
    if (/\p{Extended_Pictographic}/u.test(text)) {
      const [colours, cover] = [new Uint8Array(columns * rows * 3), new Uint8Array(columns * rows)];
      for (let i = 0; i < cover.length; i += 1) {
        colours.set(data.subarray(i * 4, i * 4 + 3), i * 3);
        cover[i] = data[i * 4 + 3];
      }
      return { ...place, bits: new Uint8Array(0), picture: { colours, cover } };
    }
    const across = Math.ceil(columns / 8);
    const bits = new Uint8Array(across * rows);
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        if (data[(row * columns + column) * 4 + 3] > 127) bits[row * across + (column >> 3)] |= 128 >> (column & 7);
      }
    }
    return { ...place, bits };
  };
}

function paint(context: CanvasRenderingContext2D, marks: readonly Mark[], type: string): void {
  for (const mark of marks) {
    context.save();
    if (mark.kind === "group") {
      if (mark.clip) {
        context.beginPath();
        context.rect(mark.clip.x, mark.clip.y, mark.clip.w, mark.clip.h);
        context.clip();
      }
      context.transform(...mark.at);
      paint(context, mark.marks, type);
    } else if (mark.kind === "path") {
      const path = new Path2D(mark.d);
      if (mark.fill) {
        context.fillStyle = mark.fill;
        context.fill(path);
      }
      if (mark.line) {
        context.strokeStyle = mark.line;
        context.lineWidth = mark.width ?? 0.2;
        context.lineJoin = "round";
        context.lineCap = mark.dash ? "butt" : "round";
        context.setLineDash([...(mark.dash ?? [])]);
        context.stroke(path);
      }
    } else {
      context.transform(...mark.at);
      // Letters of a few units come out crooked, so they are drawn large and made smaller.
      context.scale(mark.size / 100, mark.size / 100);
      context.font = `700 100px ${type}`;
      context.textAlign = mark.align === "middle" ? "center" : mark.align === "end" ? "right" : "left";
      context.fillStyle = mark.fill;
      context.fillText(mark.text, 0, 0);
    }
    context.restore();
  }
}

/** A PNG of some marks. `frame` is the part of the drawing to show, `longest` the longer side in pixels. */
export async function pictureOf(marks: readonly Mark[], frame: { x: number; y: number; w: number; h: number }, longest: number, ground: string | null): Promise<Blob> {
  await fontReady();
  const scale = longest / Math.max(frame.w, frame.h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(frame.w * scale);
  canvas.height = Math.round(frame.h * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  if (ground) {
    context.fillStyle = ground;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.setTransform(scale, 0, 0, scale, -frame.x * scale, -frame.y * scale);
  paint(context, marks, family());
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture"))), "image/png"));
}
