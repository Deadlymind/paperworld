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
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\uD800-\uDFFF\uFFFE\uFFFF]/gu, "");

// Rotate the whole pattern only if it saves paper. Never scale geometry.
export function layout(faces: Face[], size: string) {
  const points = faces.flatMap((f) => f.poly);
  function measure(angle: number) {
    const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180);
    const box = bounds(angle ? points.map(([x, y]) => [x*c - y*s, x*s + y*c]) : points);
    const w = Math.ceil(box.w - 1e-8) + 10, h = Math.ceil(box.h - 1e-8) + 10;
    const plan = tiles(w, h, size);
    return { x: box.x - 5, y: box.y - 5, w, h, angle, sheets: plan.cols * plan.rows };
  }
  let best = measure(0);
  for (let a = 3; a < 180 && best.sheets > 1; a += 3) {
    const candidate = measure(a);
    if (candidate.sheets < best.sheets) best = candidate;
  }
  return best;
}

export function net(faces: Face[], foldMarks = true, size = "custom", lowInk = false) {
  const { x, y, w, h, angle } = layout(faces, size);
  const seen = new Set<string>();
  let parts = "",
    cuts = "",
    scores = "";
  for (const f of faces) {
    parts +=
      '<polygon points="' +
      lines(f.poly) +
      '" fill="' +
      (lowInk ? "#ffffff" : f.fill) +
      '"/>' +
      (f.art || "");
    f.poly.forEach(([x, y], i) => {
      const [u, v] = f.poly[(i + 1) % f.poly.length];
      const path = "M" + x + " " + y + "L" + u + " " + v;
      if (f.folds?.includes(i)) {
        // A reversed second pass fills in the gaps of a dashed score line.
        const key = [[x,y],[u,v]].map((p) => p.map((n) => Math.round(n * 1e5)).join(",")).sort().join("/");
        if (!seen.has(key)) scores += path;
        seen.add(key);
      }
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
    x +
    " " +
    y +
    " " +
    w +
    " " +
    h +
    '"><g transform="rotate(' + angle + ')">' +
    parts +
    marking +
    "</g></svg>";
  const plan = tiles(w, h, size);
  const pages = new Set<number>();
  if (plan.rows * plan.cols === 1) pages.add(0);
  else {
    // Omit tiles fully outside every facet, leaving a margin for cut strokes.
    const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180);
    for (const face of faces) {
      const box = bounds(face.poly.map(([u, v]) => [u*c - v*s - x, u*s + v*c - y]));
      const firstRow = Math.floor((box.y - 0.25) / plan.dy);
      const firstCol = Math.floor((box.x - 0.25) / plan.dx);
      for (let row = firstRow; row * plan.dy <= box.y + box.h + 0.25; row++)
        for (let col = firstCol; col * plan.dx <= box.x + box.w + 0.25; col++)
          pages.add(row * plan.cols + col);
    }
  }
  return { svg, w, h, x, y, angle, pages };
}

// Convert a point in the displayed SVG's viewBox back to net coordinates.
export function faceAt(faces: Face[], angle: number, x: number, y: number) {
  const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180);
  const u = x*c + y*s, v = y*c - x*s;
  return faces.findIndex(({poly, id}) => id !== "tab" && poly.every(([a,b], i) => {
    const [d,e] = poly[(i+1) % poly.length];
    return (u-a)*(e-b) - (v-b)*(d-a) <= 1e-6;
  }));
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

// Capture these values at the start of the export, before any asynchronous work.
type PrintInfo = {
  lang: string;
  rtl: boolean;
  title: string;
  description: string;
  scale: string;
};

export function printSVG(svg: string, info: PrintInfo) {
  const language = escapeXML(info.lang);
  const direction = info.rtl ? "rtl" : "ltr";
  // Direction applies to the captions, never to the user's own face lettering.
  return svg.replace(/^<svg ([^>]+)>/, (_, attributes) =>
    `<svg ${attributes} lang="${language}" xml:lang="${language}">` +
    `<title direction="${direction}">${escapeXML(info.title)}</title>` +
    `<desc direction="${direction}">${escapeXML(info.description)}</desc>`,
  );
}

// The built-in PDF font cannot encode all unit names. Shape non-Latin text
// in the browser once and reuse the same image above each 20 mm scale line.
async function scaleLabel(info: PrintInfo) {
  const canvas = document.createElement("canvas");
  canvas.width = 300;
  canvas.height = 60;
  canvas.lang = info.lang;
  const ctx = canvas.getContext("2d")!;
  ctx.font = '36px "Loadout Script", system-ui, sans-serif';
  await document.fonts.load(ctx.font, info.scale).catch(() => []);
  ctx.direction = info.rtl ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(info.scale, 150, 30, 290);
  return (await raster(canvas)).arrayBuffer();
}

export async function savePrint(
  result: ReturnType<typeof net>,
  size: string,
  name: string,
  info: PrintInfo,
) {
  const { w, h, svg } = result;
  const { PDFDocument, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setLanguage(info.lang);
  pdf.setTitle(info.title);
  pdf.setSubject(info.description);
  const scaleImage = /[^ -~]/.test(info.scale)
    ? await pdf.embedPng(await scaleLabel(info))
    : undefined;
  const { width, height, dx, dy, cols, rows } = tiles(w, h, size);
  const mm = 72 / 25.4;
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      if (!result.pages.has(row * cols + col)) continue;
      const page = pdf.addPage([width * mm, height * mm]);
      const cw = Math.min(w - col * dx, dx),
        ch = Math.min(h - row * dy, dy);
      const canvas = document.createElement("canvas");
      const factor = Math.min(300 / 25.4, Math.sqrt(15_000_000 / (cw * ch)), 8192 / Math.max(cw, ch));
      canvas.width = Math.round(cw * factor);
      canvas.height = Math.round(ch * factor);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Rasterise just this tile, keeping fractional Letter cuts in mm.
      const view = [result.x + col * dx, result.y + row * dy, cw, ch].join(" ");
      const tile = svg.replace(/<svg[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" preserveAspectRatio="none" viewBox="${view}">`);
      ctx.drawImage(await svgImage(tile), 0, 0);
      const png = await pdf.embedPng(
        await (await raster(canvas)).arrayBuffer(),
      );
      canvas.width = canvas.height = 0;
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
      if (scaleImage) {
        page.drawImage(scaleImage, { x: start, y: 8 * mm, width: 20 * mm, height: 4 * mm });
      } else {
        page.drawText(info.scale, { x: start, y: 8 * mm, size: 6 });
      }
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
