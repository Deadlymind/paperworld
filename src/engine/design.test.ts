import { expect, it } from "vitest";
import { bodyOf, build, cleanDesign, cleanText, type Design, firstDesign, fromCode, isLaidOut, keepLayout, limits, makingOf, sameKind, toCode, widthOf, withShape } from "./design";
import { far } from "./exact";
import { lift } from "./fold";
import { writeOBJ, readOBJ } from "./files";
import { layOut } from "./sheets";
import { ModelError } from "./skin";
import { solidFor } from "./solids";
import { contains, type Point, through } from "./vec";

const busy: Design = {
  ...firstDesign,
  shape: { kind: "shape", id: "crystal", sides: 7 },
  height: 143,
  papers: ["#010203", "#fafafa", "#00ff00", "#123456"],
  pattern: { kind: "stars", size: 12, colour: "#ff00aa" },
  faces: { 2: { fill: "#abcdef", text: "紙の星 & <b>" }, 9: { pattern: { kind: "plain", size: 8, colour: null } } },
  tab: 7,
  numbers: false,
  folds: false,
  lowInk: true,
  paper: "A3",
  split: false,
};

it("puts a whole design into an address and reads it back", () => {
  const code = toCode(busy);
  expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(fromCode(code ?? "")).toEqual(busy);
  for (const text of ["", "a", "ab", "abc", "abcd"]) {
    const design = { ...firstDesign, faces: { 1: { text: `x${text}` } } };
    expect(fromCode(toCode(design) ?? "")).toEqual(design);
  }
});

it("never lets a broken address through", () => {
  const code = toCode(busy) ?? "";
  for (const bad of ["", "A", "!!!!", code.slice(0, 40), `${code}%20`, "bnVsbA", "MTIz"]) expect(fromCode(bad)).toBeUndefined();
  // A model of one's own is too large for an address.
  const mesh = readOBJ(writeOBJ(solidFor({ kind: "shape", id: "cube" }), 1, "cube"));
  expect(toCode({ ...firstDesign, shape: { kind: "own", name: "cube", mesh, base: mesh } })).toBeUndefined();
});

it("makes a safe design of anything", () => {
  for (const rubbish of [undefined, null, 7, "x", [], {}, { shape: { kind: "shape", id: "teapot" } }]) expect(cleanDesign(rubbish)).toEqual({ ...firstDesign, pattern: { kind: "plain", size: 8, colour: null } });
  const clean = cleanDesign({
    shape: { kind: "shape", id: "crystal", sides: 5000 },
    height: 1e9,
    tab: -3,
    papers: ["red", "#fff", 1, null],
    paper: "Wallpaper",
    pattern: { kind: "dots", size: Number.NaN, colour: "url(#x)" },
    faces: { 1: { fill: "#ABCDEF", text: "a\u0000b" }, 400: { fill: "#000000" }, "-1": {}, x: {}, 2: { text: "   " } },
    numbers: "yes",
  });
  expect(clean.shape).toEqual({ kind: "shape", id: "crystal", sides: 10 });
  expect([clean.height, clean.tab, clean.paper, clean.numbers]).toEqual([limits.height[1], 0, "A4", true]);
  expect(clean.papers).toEqual(firstDesign.papers);
  expect(clean.pattern).toEqual({ kind: "dots", size: 7, colour: null });
  expect(clean.faces).toEqual({ 1: { fill: "#abcdef", text: "ab" } });
  expect(cleanDesign({ shape: { kind: "rock", seed: -4, detail: 1e6 } }).shape).toEqual({ kind: "rock", seed: 1, detail: 40 });
  expect(() => cleanDesign({ shape: { kind: "own", name: "flat", mesh: { points: [[0, 0, 0], [1, 0, 0], [0, 0, 1]], faces: [[0, 1, 2], [2, 1, 0]] } } })).toThrow(ModelError);
});

it("cuts words to whole letters", () => {
  expect(cleanText("👩‍🚀".repeat(20)).length).toBeGreaterThan(0);
  expect([...cleanText("🎁".repeat(40))]).toHaveLength(limits.text);
  expect(cleanText("tab\there\n")).toBe("tabhere");
});

it("dresses a new shape in its own pattern until the visitor chose one", () => {
  const crystal = withShape(firstDesign, { kind: "shape", id: "crystal" });
  expect(crystal.pattern.kind).toBe("stars");
  expect(withShape(crystal, { kind: "shape", id: "globe" }).pattern.kind).toBe("world");
  const chosen: Design = { ...crystal, pattern: { kind: "checks", size: 9, colour: null }, faces: { 1: { text: "hi" } } };
  const next = withShape(chosen, { kind: "shape", id: "house" });
  expect(next.pattern).toEqual(chosen.pattern);
  // Faces have other numbers on another shape, so what was written on them goes.
  expect(next.faces).toEqual({});
});

it("sets a word upright and inside its face, however narrow", () => {
  for (const id of ["globe", "star", "heart", "house", "whale", "tree"]) {
    const count = solidFor({ kind: "shape", id }).faces.length;
    const faces = Object.fromEntries(Array.from({ length: count }, (_, face) => [face, { text: "Merry" }]));
    const model = build({ ...withShape(firstDesign, { kind: "shape", id }), faces, height: 90 });
    model.art.forEach(({ label }, face) => {
      if (!label) throw new Error("no label");
      const { size, at, room } = label;
      // The place that a pattern leaves free lies in the face too.
      const free = [...room.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]): Point => [Number(x), Number(y)]);
      expect(free).toHaveLength(4);
      if (size > 0.7) expect(free.every((corner) => contains(model.net.faces[face].poly.map(([x, y]): Point => [x, y]), corner))).toBe(true);
      const wide = size * 1.5;
      const corners = ([[-wide, -size * 0.4], [wide, -size * 0.4], [wide, size * 0.4], [-wide, size * 0.4]] as Point[]).map((point) => through(at, point));
      if (size > 0.7) expect(corners.every((corner) => contains(model.net.faces[face].poly, corner))).toBe(true);
      // The top of the letters is never below their feet.
      const [foot, head] = [[0, 0], [0, -size]].map((point) => lift(model.standing[face], through(at, point as Point)));
      expect(head[1]).toBeGreaterThanOrEqual(foot[1] - 1e-6);
    });
  }
});

it("lets a word climb a tall and narrow face, where level letters would be tiny", () => {
  const shape = { kind: "shape", id: "pencil" } as const;
  const faces = Object.fromEntries(solidFor(shape).faces.map((_, face) => [face, { text: "Merry" }]));
  const model = build({ ...withShape(firstDesign, shape), faces, height: 120 });
  // The six long sides of the pencil, 75 mm high and 22 mm wide.
  const tall = model.net.faces.flatMap(({ id, poly }) => {
    const [one, other, again] = poly.map(([x, y], i) => far(poly[(i + 1) % poly.length][0] - x, poly[(i + 1) % poly.length][1] - y));
    const [across, along] = [Math.min(one, other), Math.max(one, other)];
    return poly.length === 4 && Math.abs(one - again) < 0.1 && along > across * 3 ? [{ id, across }] : [];
  });
  expect(tall).toHaveLength(6);
  for (const { id, across } of tall) {
    const { label } = model.art[id];
    if (!label) throw new Error("no label");
    // Level, all five letters would have to find room in the width of the face.
    expect(label.size).toBeGreaterThan((across / widthOf("Merry")) * 1.6);
    expect(label.size).toBeLessThan(across);
    const [start, end] = [[0, 0], [1, 0]].map((point) => lift(model.standing[id], through(label.at, point as Point)));
    // It reads from the bottom to the top.
    expect(end[1] - start[1]).toBeGreaterThan(0.98);
  }
});

it("remembers sheets and patterns instead of making them again", () => {
  const one = build(firstDesign);
  expect(build({ ...firstDesign, papers: busy.papers }).net).toBe(one.net);
  expect(build({ ...firstDesign, height: 91 }).net).not.toBe(one.net);
});

it("keeps letters that need joining, and drops what turns the reading direction", () => {
  expect(cleanText("می\u200cخواهم")).toBe("می\u200cخواهم");
  expect(cleanText("\u202egnp.exe\u2066x\u0007")).toBe("gnp.exex");
  expect(cleanText("👩\u200d🚀!")).toBe("👩\u200d🚀!");
  expect(cleanText("abcdefghijklmnopqrstuvwxyz")).toHaveLength(limits.text);
  expect(cleanText("a\ud800b", 60)).toBe("ab");
});

it("takes over sheets that were worked out elsewhere", () => {
  const design: Design = { ...firstDesign, height: 77.5 };
  expect(isLaidOut(design)).toBe(false);
  // What arrives from a worker is a copy.
  const layout = structuredClone(layOut(solidFor(design.shape), makingOf(design)));
  keepLayout(design, layout);
  expect(isLaidOut(design)).toBe(true);
  expect(build(design).layout).toBe(layout);
  // New colours need no new sheets.
  expect(isLaidOut({ ...design, papers: busy.papers, title: "Moon" })).toBe(true);
  expect(isLaidOut({ ...design, tab: 3 })).toBe(false);
  expect(bodyOf(design).art).toHaveLength(20);
});

it("knows when it is still the same model", () => {
  const star = (sides: number) => ({ kind: "shape", id: "star", sides }) as const;
  expect(sameKind(star(5), star(7))).toBe(true);
  expect(sameKind(star(5), { kind: "shape", id: "cube" })).toBe(false);
  expect(sameKind({ kind: "rock", seed: 7, detail: 12 }, { kind: "rock", seed: 7, detail: 20 })).toBe(true);
  expect(sameKind({ kind: "rock", seed: 7, detail: 12 }, { kind: "gem", seed: 7, detail: 7 })).toBe(false);
  const named: Design = { ...firstDesign, shape: star(5), title: "Morning star" };
  expect(withShape(named, star(8)).title).toBe("Morning star");
  expect(withShape(named, { kind: "shape", id: "cube" }).title).toBeUndefined();
});
