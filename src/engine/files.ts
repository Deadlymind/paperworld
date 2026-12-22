// 3D files in and out: OBJ and STL.
import { layFlat, type Solid } from "./mesh";
import { type Mesh, ModelError } from "./skin";
import { normalOf, triangles, unit, type Vec } from "./vec";

export const biggestFile = 60 * 1024 * 1024;
/** A hint for the visitor rather than a limit of the format: reducing more than this takes too long in a browser. */
export const mostTriangles = 600_000;

const tooMany = () => new ModelError("This model has too many faces to open here. Reduce it below {most} faces in your 3D program first.", { most: mostTriangles });

/** Wavefront OBJ: points and faces. Materials, normals and texture places are not needed for paper. */
export function readOBJ(text: string): Mesh {
  const points: Vec[] = [];
  const faces: number[][] = [];
  let start = 0;
  let number = 0;
  let carried = "";
  while (start < text.length) {
    let end = text.indexOf("\n", start);
    if (end < 0) end = text.length;
    number += 1;
    let line = carried + text.slice(start, end).trim();
    start = end + 1;
    carried = "";
    if (line.endsWith("\\")) {
      carried = `${line.slice(0, -1)} `;
      continue;
    }
    if (line[0] !== "v" && line[0] !== "f") continue;
    const comment = line.indexOf("#");
    if (comment >= 0) line = line.slice(0, comment).trimEnd();
    const words = line.split(/\s+/);
    if (words[0] === "v") {
      const [x, y, z] = [Number(words[1]), Number(words[2]), Number(words[3])];
      if (words.length < 4 || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) throw new ModelError("Line {line} of this OBJ file has a corner without a valid position.", { line: number });
      points.push([x, y, z]);
    } else if (words[0] === "f") {
      const face = words.slice(1).map((word) => {
        const index = Number.parseInt(word, 10);
        // Negative numbers count back from the last corner read so far.
        const at = index < 0 ? points.length + index : index - 1;
        if (!Number.isInteger(at) || at < 0 || at >= points.length) throw new ModelError("Line {line} of this OBJ file uses a corner that does not exist.", { line: number });
        return at;
      });
      if (face.length < 3 || new Set(face).size !== face.length) throw new ModelError("Line {line} of this OBJ file has a face that is not a proper polygon.", { line: number });
      if (faces.push(face) > mostTriangles) throw tooMany();
    }
  }
  if (!faces.length) throw new ModelError("This OBJ file has no faces.");
  return { points, faces };
}

/** STL, as text or binary. STL comes from 3D printing, where z points up. */
export function readSTL(buffer: ArrayBuffer): Mesh {
  const upright = (x: number, y: number, z: number): Vec => [x, z, -y];
  const view = new DataView(buffer);
  const count = buffer.byteLength >= 84 ? view.getUint32(80, true) : 0;
  const points: Vec[] = [];
  const faces: number[][] = [];
  // Some programs start binary files with "solid" too, so the size decides.
  if (count > 0 && buffer.byteLength >= 84 + count * 50) {
    if (count > mostTriangles) throw tooMany();
    for (let face = 0; face < count; face += 1) {
      const from = 84 + face * 50 + 12;
      for (let corner = 0; corner < 3; corner += 1) {
        const at = from + corner * 12;
        points.push(upright(view.getFloat32(at, true), view.getFloat32(at + 4, true), view.getFloat32(at + 8, true)));
      }
      faces.push([face * 3, face * 3 + 1, face * 3 + 2]);
    }
    return { points, faces };
  }
  const text = new TextDecoder().decode(buffer);
  if (!/^\s*solid\b/i.test(text)) throw new ModelError("This is not a complete STL file.");
  const number = "([-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?)";
  for (const [, x, y, z] of text.matchAll(new RegExp(`vertex\\s+${number}\\s+${number}\\s+${number}`, "gi"))) points.push(upright(Number(x), Number(y), Number(z)));
  if (points.length % 3) throw new ModelError("This is not a complete STL file.");
  for (let i = 0; i + 2 < points.length; i += 3) faces.push([i, i + 1, i + 2]);
  if (!faces.length) throw new ModelError("This STL file has no faces.");
  if (faces.length > mostTriangles) throw tooMany();
  return { points, faces };
}

/** Reads a file by its ending, or by its content when the ending says nothing. */
export async function readModel(file: File): Promise<Mesh> {
  if (file.size > biggestFile) throw new ModelError("This file is larger than {size} MB.", { size: Math.round(biggestFile / 1024 / 1024) });
  if (!file.size) throw new ModelError("This file is empty.");
  const buffer = await file.arrayBuffer();
  if (/\.stl$/i.test(file.name)) return readSTL(buffer);
  const text = new TextDecoder().decode(buffer);
  if (/\.obj$/i.test(file.name) || /^\s*(#|v |o |g |mtllib )/m.test(text.slice(0, 2000))) return readOBJ(text);
  return readSTL(buffer);
}

const short = (value: number): string => String(Math.round(value * 10000) / 10000);

/** The model in millimetres, standing on height 0. */
const sized = (solid: Solid, height: number): Vec[] => solid.points.map(([x, y, z]) => [x * height, (y + 0.5) * height, z * height]);

export function writeOBJ(solid: Solid, height: number, name: string): string {
  const title = name.replace(/\s+/g, " ").trim() || "model";
  return `# ${title}, millimetres\no ${title.replace(/ /g, "_")}\n${sized(solid, height).map((point) => `v ${point.map(short).join(" ")}`).join("\n")}\n${solid.faces.map((face) => `f ${face.map((id) => id + 1).join(" ")}`).join("\n")}\n`;
}

/** Binary STL with z up, as 3D printers expect it. */
export function writeSTL(solid: Solid, height: number): ArrayBuffer {
  const points = sized(solid, height);
  const all = solid.faces.flatMap((face) => triangles(layFlat(face.map((id) => points[id]))).map((three) => three.map((i) => points[face[i]])));
  const buffer = new ArrayBuffer(84 + all.length * 50);
  const view = new DataView(buffer);
  new TextEncoder().encodeInto("Paper model, millimetres, z up", new Uint8Array(buffer, 0, 80));
  view.setUint32(80, all.length, true);
  let at = 84;
  for (const corners of all) {
    const normal = unit(normalOf(corners));
    for (const [x, y, z] of [normal, ...corners]) {
      view.setFloat32(at, x, true);
      view.setFloat32(at + 4, -z, true);
      view.setFloat32(at + 8, y, true);
      at += 12;
    }
    at += 2;
  }
  return buffer;
}

