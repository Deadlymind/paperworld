import { download, svgImage, raster } from "./util";

export type Point = [number, number];
export type Vec = [number, number, number];
export type Face = {
  id: string;
  poly: Point[];
  world: Vec[];
  fill: string;
  art?: string;
  folds?: number[];
};
export function vector(a: Vec, b: Vec, t = 1): Vec {
  return [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
}
export function scaled(v: Vec, t: number): Vec {
  return [v[0] * t, v[1] * t, v[2] * t];
}
export function cross(a: Vec, b: Vec): Vec {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
export function rotate([x, y, z]: Vec, yaw: number, pitch: number): Vec {
  const a = (yaw * Math.PI) / 180,
    b = (pitch * Math.PI) / 180,
    r = x * Math.cos(a) + z * Math.sin(a),
    q = z * Math.cos(a) - x * Math.sin(a);
  return [
    r,
    y * Math.cos(b) + q * Math.sin(b),
    q * Math.cos(b) - y * Math.sin(b),
  ];
}
export function bounds(points: Point[]) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]),
    x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
export function lines(points: Point[]) {
  return points.map((p) => p.join(",")).join(" ");
}
export const escapeXML = (s: string) =>
  s
    .replace(/[<>&"']/g, (ch) => "&#" + ch.charCodeAt(0) + ";")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
export function net(faces: Face[], foldMarks = true) {
  const box = bounds(faces.flatMap((f) => f.poly)),
    w = Math.ceil(box.w) + 10,
    h = Math.ceil(box.h) + 10;
  let parts = "",
    cuts = "",
    scores = "";
  for (const f of faces) {
    parts +=
      '<polygon points="' +
      lines(f.poly) +
      '" fill="' +
      f.fill +
      '"/>' +
      (f.art || "");
    f.poly.forEach(([x, y], i) => {
      const [u, v] = f.poly[(i + 1) % f.poly.length];
      const path = "M" + x + " " + y + "L" + u + " " + v;
      if (f.folds?.includes(i)) scores += path;
      else cuts += path;
    });
  }
  const marking =
    '<path d="' +
    cuts +
    '" stroke="#1f2330" stroke-width="0.22" fill="none"/>' +
    (foldMarks
      ? '<path d="' +
        scores +
        '" stroke="white" stroke-width=".35" fill="none"/><path d="' +
        scores +
        '" stroke="#365aac" stroke-width=".26" stroke-dasharray="1.4 1" fill="none"/>'
      : "");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    'mm" height="' +
    h +
    'mm" viewBox="' +
    (box.x - 5) +
    " " +
    (box.y - 5) +
    " " +
    w +
    " " +
    h +
    '">' +
    parts +
    marking +
    "</svg>";
  return { svg, w, h };
}
export function project(faces: Face[], yaw: number, pitch: number) {
  const list = faces
    .map((f) => {
      const p = f.world.map((v) => rotate(v, yaw, pitch));
      const [s, t, u] = p,
        normal = cross(vector(t, s, -1), vector(u, s, -1));
      const light =
        (normal[0] * -0.48 + normal[1] * -0.7 + normal[2] * 0.4) /
        (Math.hypot(...normal) || 1);
      const depth = p.reduce((v, b) => v + b[2], 0) / p.length;
      const projected = p.map(([x, y]) => [x, y] as Point);
      const [[x, y], [xx, xy], [yx, yy]] = f.poly;
      const a = xx - x,
        b = xy - y,
        c = yx - x,
        d = yy - y,
        det = a * d - b * c;
      const ux = ((t[0] - s[0]) * d - (u[0] - s[0]) * b) / det,
        vx = ((u[0] - s[0]) * a - (t[0] - s[0]) * c) / det;
      const uy = ((t[1] - s[1]) * d - (u[1] - s[1]) * b) / det,
        vy = ((u[1] - s[1]) * a - (t[1] - s[1]) * c) / det;
      const transform =
        "matrix(" +
        [ux, uy, vx, vy, s[0] - ux * x - vx * y, s[1] - uy * x - vy * y].join(
          " ",
        ) +
        ")";
      const face =
        '<g transform="' +
        transform +
        '"><polygon fill="' +
        f.fill +
        '" points="' +
        lines(f.poly) +
        '"/>' +
        (normal[2] > 0 ? f.art || "" : "") +
        '<polygon points="' +
        lines(f.poly) +
        '" fill="#120c22" opacity="' +
        (normal[2] > 0 ? 0.18 - 0.17 * light : 0.23) +
        '" stroke="#1114" stroke-width=".3"/></g>';
      return { depth, face, projected };
    })
    .sort((a, b) => a.depth - b.depth);
  const box = bounds(list.flatMap((f) => f.projected)),
    m = Math.max(box.w, box.h) * 0.05;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
    [box.x - m, box.y - m, box.w + 2 * m, box.h + 2 * m].join(" ") +
    '" width="1500" height="1500">' +
    list.map((f) => f.face).join("") +
    "</svg>"
  );
}
export function tiles(w: number, h: number, size: string) {
  const [a, b] =
    size === "a4"
      ? [210, 297]
      : size === "letter"
        ? [215.9, 279.4]
        : [w + 14, h + 20];
  const plan = (width: number, height: number) => {
    const dx = width - 14,
      dy = height - 20;
    return {
      width,
      height,
      dx,
      dy,
      cols: Math.ceil(w / dx),
      rows: Math.ceil(h / dy),
    };
  };
  const x = plan(a, b),
    y = plan(b, a);
  return x.rows * x.cols <= y.rows * y.cols ? x : y;
}
export async function savePrint(
  result: ReturnType<typeof net>,
  size: string,
  name: string,
) {
  const { w, h, svg } = result;
  const { PDFDocument, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const { width, height, dx, dy, cols, rows } = tiles(w, h, size);
  const mm = 72 / 25.4;
  const im = await svgImage(
    svg.replace(
      'width="' + w + 'mm" height="' + h + 'mm"',
      'width="' + w * 10 + '" height="' + h * 10 + '"',
    ),
  );
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const page = pdf.addPage([width * mm, height * mm]);
      const cw = Math.min(w - col * dx, dx),
        ch = Math.min(h - row * dy, dy);
      const canvas = document.createElement("canvas");
      const factor = Math.min(11.8, Math.sqrt(15_000_000 / (cw * ch)));
      canvas.width = Math.round(cw * factor);
      canvas.height = Math.round(ch * factor);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(
        im,
        col * dx * 10,
        row * dy * 10,
        cw * 10,
        ch * 10,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      const png = await pdf.embedPng(
        await (await raster(canvas)).arrayBuffer(),
      );
      const x = 7 * mm,
        y = (height - 7 - ch) * mm;
      page.drawImage(png, { x, y, width: cw * mm, height: ch * mm });
      if (cols * rows > 1)
        page.drawRectangle({
          x,
          y,
          width: cw * mm,
          height: ch * mm,
          borderWidth: 0.4,
          borderColor: rgb(0.77, 0.78, 0.8),
        });
      page.drawText(
        name + "   /   " + (col + 1) + "," + (row + 1) + "   /   100%",
        { x, y: 7 * mm, size: 7 },
      );
      const start = (width - 29) * mm;
      page.drawLine({
        start: { x: start, y: 7 * mm },
        end: { x: start + 20 * mm, y: 7 * mm },
        thickness: 1,
      });
      page.drawText("20 mm", { x: start, y: 8 * mm, size: 6 });
    }
  const bytes = await pdf.save();
  download(
    new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
    name + ".pdf",
  );
}
export async function renderPNG(svg: string, name: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1800;
  canvas.getContext("2d")!.drawImage(await svgImage(svg), 0, 0, 1800, 1800);
  download(await raster(canvas), name + ".png");
}
