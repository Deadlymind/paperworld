// Folded paper as marks: the same picture for the screen, the printed guide and image files.
import { tone } from "./colour";
import type { Body, Label } from "./design";
import { ink, type Mark, needsLine, underline } from "./draw";
import { atan2, far } from "./exact";
import { outlineOf } from "./patterns";
import type { Seen } from "./scene";
import type { Tab } from "./unfold";
import type { Matrix } from "./vec";

type Options = {
  /** 1 is full light and shade, 0 is flat colour as it is printed. */
  depth?: number;
  /** Width of a dark line around every face, 0 for none. */
  outline?: number;
  /** Leave the colours out. */
  white?: boolean;
  /** Write the seam numbers on the tabs. */
  numbers?: boolean;
};

/** A word whose middle, not its baseline, sits at the given place. */
export const wordAt = ({ at: [a, b, c, d, e, f], size }: Pick<Label, "at" | "size">): Matrix => [a, b, c, d, e + c * size * 0.35, f + d * size * 0.35];

/** Room for a number in the middle of a tab, or undefined when it would be too small to read. */
function numberOn({ poly: [a, m, n, b] }: Tab): { at: Matrix; size: number } | undefined {
  const size = Math.min(3, far(m[0] - a[0], m[1] - a[1]) * 0.55);
  if (size <= 0.9) return undefined;
  let angle = atan2(b[1] - a[1], b[0] - a[0]);
  if (angle > Math.PI / 2 || angle <= -Math.PI / 2) angle += Math.PI;
  const length = far(b[0] - a[0], b[1] - a[1]) || 1;
  const sense = angle > Math.PI / 2 || Math.abs(angle - atan2(b[1] - a[1], b[0] - a[0])) > 1 ? -1 : 1;
  const [c, s] = [((b[0] - a[0]) / length) * sense, ((b[1] - a[1]) / length) * sense];
  return { size, at: wordAt({ at: [c, s, -s, c, (a[0] + m[0] + n[0] + b[0]) / 4, (a[1] + m[1] + n[1] + b[1]) / 4], size }) };
}

export function sceneMarks({ art, net }: Body, seen: readonly Seen[], { depth = 1, outline = 0, white = false, numbers = false }: Options = {}): Mark[] {
  const marks: Mark[] = [];
  for (const { key, shape, matrix, front, shade } of seen) {
    const id = Number(key.slice(1));
    const dark = shade * depth;
    if (key[0] === "t") {
      const { tab, number } = net.seams[id];
      marks.push({ kind: "path", layer: "colour", d: outlineOf(shape), fill: tone("#ffffff", dark * 0.7), line: ink, width: outline || 0.22 });
      const place = tab && front && numbers ? numberOn(tab) : undefined;
      if (!place) continue;
      const text = String(number);
      const inner: Mark[] = [{ kind: "text", layer: "note", text, at: place.at, size: place.size, fill: ink, align: "middle" }];
      if (needsLine(number)) inner.push({ kind: "path", layer: "note", d: underline(place.at, text, place.size), line: ink, width: place.size * 0.09 });
      marks.push({ kind: "group", at: matrix, marks: inner });
      continue;
    }
    const { fill, pattern, label, ink: own } = art[id];
    const paper = tone(front && !white ? fill : "#ffffff", dark);
    marks.push({ kind: "path", layer: "colour", d: outlineOf(shape), fill: paper, line: outline ? ink : paper, width: outline || 0.3 });
    if (!front) continue;
    const inner: Mark[] = [];
    if (pattern && !white) inner.push({ kind: "path", layer: "colour", d: pattern.d, fill: tone(pattern.colour, dark * 0.8) });
    if (label && pattern && !white) inner.push({ kind: "path", layer: "colour", d: label.room, fill: paper });
    if (label) inner.push({ kind: "text", layer: "colour", text: label.text, at: wordAt(label), size: label.size, fill: white ? ink : own, align: "middle", own: true });
    if (inner.length) marks.push({ kind: "group", at: matrix, marks: inner });
  }
  return marks;
}
