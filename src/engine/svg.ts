// Marks as an SVG file, in real millimetres.
import type { Layer, Mark } from "./draw";
import type { Matrix } from "./vec";

/** Characters that XML forbids or reads as markup. */
export const escapeText = (text: string): string =>
  text
    // biome-ignore lint/suspicious/noControlCharactersInRegex: XML forbids exactly these.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const short = (value: number): string => String(Math.round(value * 10000) / 10000);
export const matrixText = (matrix: Matrix): string => `matrix(${matrix.map(short).join(" ")})`;

let clips = 0;
export function marksToSvg(marks: readonly Mark[], only?: Layer): string {
  return marks
    .map((mark) => {
      if (mark.kind === "group") {
        const inner = marksToSvg(mark.marks, only);
        if (!inner) return "";
        const placed = `<g transform="${matrixText(mark.at)}">${inner}</g>`;
        if (!mark.clip) return placed;
        clips += 1;
        const { x, y, w, h } = mark.clip;
        return `<clipPath id="clip${clips}"><rect x="${short(x)}" y="${short(y)}" width="${short(w)}" height="${short(h)}"/></clipPath><g clip-path="url(#clip${clips})">${placed}</g>`;
      }
      if (only && mark.layer !== only) return "";
      if (mark.kind === "text") return `<text transform="${matrixText(mark.at)}" font-size="${short(mark.size)}" fill="${mark.fill}" text-anchor="${mark.align}">${escapeText(mark.text)}</text>`;
      const line = mark.line ? ` stroke="${mark.line}" stroke-width="${mark.width}" stroke-linejoin="round" stroke-linecap="${mark.dash ? "butt" : "round"}"${mark.dash ? ` stroke-dasharray="${mark.dash.join(" ")}"` : ""}` : "";
      return `<path d="${mark.d}" fill="${mark.fill ?? "none"}"${line}/>`;
    })
    .join("");
}

/** All sheets side by side, with artwork, folds and cuts on layers of their own for cutting machines. */
export function svgFile(pages: readonly { w: number; h: number; marks: Mark[] }[], title: string, about: string, names: Record<Layer, string>): string {
  const apart = 10;
  const wide = pages.reduce((sum, page) => sum + page.w + apart, -apart);
  const high = Math.max(...pages.map((page) => page.h));
  const layers = (["colour", "fold", "cut", "note"] as const).map((layer) => {
    let x = 0;
    const content = pages.map((page) => {
      const inner = marksToSvg(page.marks, layer);
      const placed = inner ? `<g transform="translate(${short(x)} 0)">${inner}</g>` : "";
      x += page.w + apart;
      return placed;
    });
    return `<g id="${layer}" inkscape:groupmode="layer" inkscape:label="${escapeText(names[layer])}">${content.join("")}</g>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${short(wide)}mm" height="${short(high)}mm" viewBox="0 0 ${short(wide)} ${short(high)}" font-family="Gabarito, 'Trebuchet MS', Arial, sans-serif" font-weight="700" direction="ltr"><title>${escapeText(title)}</title><desc>${escapeText(about)}</desc>
${layers.join("\n")}
</svg>
`;
}
