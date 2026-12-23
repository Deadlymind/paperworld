import {
  type Face,
  type Vec,
  type Point,
  vector,
  cross,
  scaled,
  escapeXML,
  layout,
} from "./paper";
// Only these messages are dictionary keys. File API errors use a generic fallback.
export class ModelError extends Error {}

export interface Mesh {
  points: Vec[];
  sides: number[][];
}
export const collection = [
  "Crystal",
  "Diamond",
  "Prism",
  "Pyramid",
  "Lantern",
  "Octahedron",
  "Tetrahedron",
  "Cube",
  "Icosahedron",
  "Spindle",
  "Frustum",
  "Dodecahedron",
];
export const ringSides: Record<string, number> = {
  Crystal: 5, Diamond: 8, Prism: 3, Pyramid: 4, Lantern: 6, Spindle: 6, Frustum: 5,
};
const length = (a: Vec) => Math.hypot(...a);
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec) => vector(a, b, -1);
const unit = (a: Vec) => scaled(a, 1 / length(a));
const normal = (v: Vec[]) => unit(cross(sub(v[1], v[0]), sub(v[2], v[0])));
const centre = (v: Vec[]) =>
  scaled(
    v.reduce((a, b) => vector(a, b), [0, 0, 0]),
    1 / v.length,
  );
const pair = (a: number, b: number) => (a < b ? a + "-" + b : b + "-" + a);

export function create(name: string, count = ringSides[name]): Mesh {
  const points: Vec[] = [],
    sides: number[][] = [];
  const ring = (n: number, y: number, r: number, start = 0) =>
    Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * (i + start)) / n;
      points.push([Math.cos(a) * r, y, Math.sin(a) * r]);
      return points.length - 1;
    });
  function cap(ids: number[], tip: number) {
    points.push([0, tip, 0]);
    ids.forEach((v, i) =>
      sides.push([v, ids[(i + 1) % ids.length], points.length - 1]),
    );
  }
  function belt(a: number[], b: number[], triangles = false) {
    a.forEach((x, i) => {
      const j = (i + 1) % a.length;
      if (triangles) sides.push([x, a[j], b[i]], [a[j], b[j], b[i]]);
      else sides.push([x, a[j], b[j], b[i]]);
    });
  }
  if (name === "Dodecahedron") {
    // The centres of an icosahedron's faces are its dual's vertices.
    const ico = create("Icosahedron");
    for (const face of ico.sides)
      points.push(centre(face.map((i) => ico.points[i])));
    ico.points.forEach((vertex, i) => {
      const around = ico.sides.flatMap((face, j) => face.includes(i) ? [j] : []);
      const right = unit(cross(vertex, [1, 0, 0]));
      const up = cross(unit(vertex), right);
      const angle = (j: number) => Math.atan2(dot(points[j], up), dot(points[j], right));
      sides.push(around.sort((a, b) => angle(a) - angle(b)));
    });
  } else if (name === "Spindle") {
    const a = ring(count, 0, 1);
    cap(a, -1.5);
    cap(a, 1.5);
  } else if (name === "Frustum") {
    const a = ring(count, -0.75, 0.55), b = ring(count, 0.75, 1);
    belt(a, b);
    sides.push(a, b);
  } else if (name === "Diamond" || name === "Crystal" || name === "Lantern") {
    const n = count;
    const a = ring(
      n,
      name === "Crystal" ? -0.85 : -0.4,
      name === "Diamond" ? 0.63 : 1,
    );
    const b = ring(
      n,
      name === "Crystal" ? 0.85 : 0,
      1,
      name === "Lantern" ? 0.5 : 0,
    );
    belt(a, b, name === "Lantern");
    if (name === "Diamond") sides.push(a);
    else cap(a, name === "Crystal" ? -1.63 : -1.25);
    cap(b, name === "Crystal" ? 1.63 : name === "Diamond" ? 1 : 1.05);
  } else if (name === "Icosahedron") {
    const a = ring(5, -0.5, 1),
      b = ring(5, 0.5, 1, 0.5);
    belt(a, b, true);
    cap(a, -Math.sqrt(1.25));
    cap(b, Math.sqrt(1.25));
  } else if (name === "Cube" || name === "Prism") {
    const n = name === "Cube" ? 4 : count,
      h = name === "Cube" ? Math.SQRT1_2 : 1.35;
    const a = ring(n, -h, 1, 0.5),
      b = ring(n, h, 1, 0.5);
    belt(a, b);
    sides.push(a, b);
  } else {
    const a = ring(name === "Tetrahedron" ? 3 : name === "Pyramid" ? count : 4, 0, 1, 0.5);
    cap(a, name === "Octahedron" ? -1 : -Math.SQRT2);
    if (name === "Octahedron") cap(a, 1);
    else sides.push(a);
  }
  return { points, sides };
}
export function readOBJ(text: string): Mesh {
  if (text.length > 200000) throw new ModelError("This mesh file exceeds 200 KB.");
  const points: Vec[] = [],
    sides: number[][] = [];
  for (const line of text.split(/\r?\n/)) {
    const [type, ...values] = line.replace(/#.*/, "").trim().split(/\s+/);
    if (type === "v") {
      const coords = values.slice(0, 3).map(Number);
      if (
        coords.length !== 3 ||
        !coords.every((v) => Number.isFinite(v) && Math.abs(v) < 1e8)
      )
        throw new ModelError("Invalid OBJ vertex.");
      // Up is down here, as on a screen. Taken as they are, own models stood on their heads and came out mirrored.
      points.push([coords[0], -coords[1], coords[2]]);
    } else if (type === "f") {
      if (values.length < 3 || values.length > 12)
        throw new ModelError("Use faces with three to twelve corners.");
      sides.push(
        values.map((value) => {
          const n = Number(value.split("/")[0]);
          return n < 0 ? points.length + n : n - 1;
        }),
      );
    }
    if (points.length > 160 || sides.length > 60)
      throw new ModelError("Use at most 160 points and 60 faces.");
  }
  if (sides.length < 4 || sides.some((f) => f.some((i) => !points[i])))
    throw new ModelError(
      "Use an OBJ with at least four joined faces and valid vertices.",
    );
  // Ignore stray OBJ vertices when computing the finished height.
  const used = [...new Set(sides.flat())];
  return {
    points: used.map((i) => points[i]),
    sides: sides.map((f) => f.map((i) => used.indexOf(i))),
  };
}
export function prepare(mesh: Mesh, height: number) {
  const center = centre(mesh.points);
  const span =
    Math.max(...mesh.points.map((v) => v[1])) -
    Math.min(...mesh.points.map((v) => v[1]));
  if (!Number.isFinite(span) || span < 0.000001)
    throw new ModelError("This mesh is flat.");
  const points = mesh.points.map((v) => scaled(sub(v, center), height / span));
  if (points.some((v) => length(v) > height * 2.5))
    throw new ModelError("Mesh too wide for its height.");
  const links = new Map<string, [number, number][]>();
  const sides = mesh.sides.map((side, k) => {
    const ids = side.slice(),
      n = normal(ids.map((i) => points[i]));
    const distance = dot(points[ids[0]], n);
    if (Math.abs(distance) < 0.001 || new Set(ids).size !== ids.length)
      throw new ModelError("Use a solid with distinct corners on each face.");
    if (distance < 0) ids.reverse();
    const corners = ids.map((i) => points[i]),
      out = normal(corners);
    if (
      !Number.isFinite(out[0]) ||
      points.some((v) => dot(sub(v, corners[0]), out) > 0.001) ||
      corners.some((v, i) => {
        const u = corners[(i + 1) % ids.length],
          w = corners[(i + 2) % ids.length];
        return (
          Math.abs(dot(sub(v, corners[0]), out)) > 0.001 ||
          length(sub(v, u)) < 2 ||
          dot(cross(sub(u, v), sub(w, u)), out) <= 0.01 ||
          corners.some((p) => dot(cross(sub(u, v), sub(p, v)), out) < -0.001)
        );
      })
    )
      throw new ModelError(
        "Use a convex model with planar faces, no repeated points and edges at least 2 mm long.",
      );
    ids.forEach((v, i) => {
      const key = pair(v, ids[(i + 1) % ids.length]);
      links.set(key, [...(links.get(key) || []), [k, i]]);
    });
    return ids;
  });
  if ([...links.values()].some((t) =>
    t.length !== 2 || sides[t[0][0]][t[0][1]] === sides[t[1][0]][t[1][1]]
  ))
    throw new ModelError("Every edge must join two faces. Weld split vertices first.");
  return { points, sides, links };
}
export function overlap(a: Point[], b: Point[]) {
  for (const p of [a, b])
    for (let i = 0; i < p.length; i++) {
      const [x, y] = p[i],
        [u, v] = p[(i + 1) % p.length],
        dx = u - x,
        dy = v - y;
      const dist = ([X, Y]: Point) => (X - x) * dy - (Y - y) * dx;
      if (
        Math.min(...b.map(dist)) >= Math.max(...a.map(dist)) - 0.00001 ||
        Math.min(...a.map(dist)) >= Math.max(...b.map(dist)) - 0.00001
      )
        return false;
    }
  return true;
}
export type Decoration = { fill?: string; text?: string };

function inscription(face: Face, text: string) {
  const { poly, world } = face;
  const x = poly.reduce((sum, p) => sum + p[0], 0) / poly.length;
  const y = poly.reduce((sum, p) => sum + p[1], 0) / poly.length;
  // Stay in the central disk, away from seams even on triangular faces.
  const radius = Math.min(...poly.map(([a,b],i) => {
    const [c,d] = poly[(i+1) % poly.length];
    return Math.abs((x-a)*(d-b) - (y-b)*(c-a)) / Math.hypot(c-a,d-b);
  }));
  const size = Math.min(radius * 0.65, radius * 1.25 / Array.from(text).length);
  const edge = unit(sub(world[1], world[0]));
  const down = cross(normal(world), edge);
  const base = Math.atan2(poly[1][1]-poly[0][1], poly[1][0]-poly[0][0]);
  const angle = (base - Math.atan2(edge[1], down[1])) * 180 / Math.PI;
  return `<text transform="translate(${x} ${y}) rotate(${angle})" unicode-bidi="plaintext" text-anchor="middle" dominant-baseline="central" font-family="sans-serif" font-weight="bold" font-size="${size}" fill="#141721" stroke="white" stroke-width="${size*0.13}" paint-order="stroke">${escapeXML(text)}</text>`;
}

export function unfold(
  mesh: Mesh,
  height: number,
  colors: string[],
  tab: number,
  guide: boolean,
  decorations: Record<number, Decoration> = {},
) {
  const { points, sides, links } = prepare(mesh, height);
  const faces: Face[] = [];
  const joined = new Set<string>();
  const place = (id: number, i: number, a: Point, b: Point): Face => {
    const world = sides[id].map((v) => points[v]);
    const xaxis = unit(sub(world[(i + 1) % world.length], world[i])),
      yaxis = cross(normal(world), xaxis);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]),
      u = (b[0] - a[0]) / len,
      v = (b[1] - a[1]) / len;
    const poly = world.map((p) => {
      const r = sub(p, world[i]),
        x = dot(r, xaxis),
        y = dot(r, yaxis);
      return [a[0] + x * u - y * v, a[1] + x * v + y * u] as Point;
    });
    return {
      id: String(id),
      world,
      poly,
      art: "",
      fill: decorations[id]?.fill ?? colors[(id * 3 + Math.floor(id / 4)) % colors.length],
      folds: [],
    };
  };
  const root = sides.reduce(
    (best, f, i) => (f.length > sides[best].length ? i : best),
    0,
  );
  faces[root] = place(root, 0, [0, 0], [1, 0]);
  const queue = [root];
  for (const id of queue) {
    sides[id].forEach((v, i) => {
      const j = (i + 1) % sides[id].length,
        key = pair(v, sides[id][j]);
      const [other, k] = links.get(key)!.find(([q]) => q !== id)!;
      if (faces[other]) return;
      const placed = place(other, k, faces[id].poly[j], faces[id].poly[i]);
      if (faces.some((f) => overlap(f.poly, placed.poly))) return;
      faces[other] = placed;
      faces[id].folds!.push(i);
      placed.folds!.push(k);
      joined.add(key);
      queue.push(other);
    });
  }
  if (queue.length !== sides.length)
    throw new ModelError(
      "Couldn’t unfold this model without overlaps. Try fewer facets.",
    );
  const model = faces.map((f, id) => {
    const text = decorations[id]?.text?.trim();
    if (text) f.art = inscription(f, text);
    return { ...f };
  });
  let seam = 0,
    missing = 0;
  for (const [key, ends] of links) {
    if (joined.has(key)) continue;
    seam++;
    const edges = ends.map(([id, i]) => {
      const face = faces[id],
        poly = face.poly,
        [x, y] = poly[i],
        [a, b] = poly[(i + 1) % poly.length],
        len = Math.hypot(a - x, b - y);
      const dx = (a - x) / len,
        dy = (b - y) / len;
      if (guide) {
        const size = Math.min(3, len * 0.09);
        face.art +=
          '<text x="' +
          ((x + a) / 2 - dy * size) +
          '" y="' +
          ((b + y) / 2 + dx * size) +
          '" text-anchor="middle" dominant-baseline="central" font-size="' +
          size +
          '" font-family="sans-serif" fill="#111" stroke="white" stroke-width=".45" paint-order="stroke">' +
          seam +
          "</text>";
      }
      return { x, y, a, b, dx, dy, len, face, i };
    });
    if (!tab) continue;
    let done = false;
    for (const scale of [1, 0.7, 0.42, 0.25])
      for (const { x, y, a, b, dx, dy, len, face, i } of edges) {
        if (done) break;
        const w = Math.min(tab * scale, len * 0.27),
          t = Math.min(len * 0.43, (w * 0.75) / scale ** 1.6);
        const poly: Point[] = [
          [x, y],
          [x + dy * w + dx * t, y - dx * w + dy * t],
          [a + dy * w - dx * t, b - dx * w - dy * t],
          [a, b],
        ];
        if (faces.some((f) => overlap(poly, f.poly))) continue;
        face.folds!.push(i);
        faces.push({ id: "tab", poly, folds: [3], fill: "#eeeeee", world: [] });
        done = true;
      }
    if (!done) missing++;
  }
  return { faces, model, missing, seam };
}
export function explode(faces: Face[], value: number) {
  return faces.map((f) => {
    const dir = centre(f.world);
    return { ...f, world: f.world.map((v) => vector(v, dir, value / 100)) };
  });
}

export function fitHeight(mesh: Mesh, height: number, tab: number, paper: string) {
  let low = 35, high = height - 1;
  let fit: number | undefined;
  while (low <= high) {
    const h = Math.floor((low + high) / 2);
    try {
      const result = unfold(mesh, h, ["white"], tab, false);
      if (layout(result.faces, paper).sheets === 1) {
        fit = h;
        low = h + 1;
      } else high = h - 1;
    } catch {
      // Short edges on imported models can rule out smaller heights.
      low = h + 1;
    }
  }
  return fit;
}
