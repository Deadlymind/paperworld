// The best nets of the shapes that come with the app, so that nobody waits for the search.
// The test of this file searches again: after a change in the search, copy its answer.
import type { Plan, Way } from "./unfold";

/** The way a net grows, and the face it grows from. */
export const found: Readonly<Record<string, string>> = {
  globe: "b17 b19 b1 b2 b3 b7 b9 b13",
  crystal: "b8 b5 b6 b9 b7 b10 b0 b14",
  diamond: "b16 b5 b7 b1 b3 b0 b2 b4",
  prism: "s2 s3 s1 b2 b3 b1 b0 b4",
  pyramid: "b0 b2 b3 b1 b4 l0 l2 l3",
  lantern: "s3 s1 s4 s5 s0 s2 s18 s19",
  octahedron: "s1 s3 s5 s7 b1 b3 b5 b7",
  tetrahedron: "s2 s0 s1 s3 b2 b0 b1 b3",
  cube: "s0 s1 s2 s3 s4 s5 b0 b1",
  icosahedron: "b1 b7 b17 b19 b2 b4 b13 b15",
  spindle: "s5 s11 s7 s0 s1 s3 s6 s9",
  frustum: "s1 s3 s4 s5 s2 s6 b0 b1",
  dodecahedron: "b1 b0 b10 b4 s4 s8 s9 s7",
  house: "s1 l0 l1 l4 s6 s2 s3 s5",
  star: "s0 s3 s4 s8 s12 s19 s15 s7",
  heart: "l3 l20 l0 l23 l5 l18 l2 l21",
  pencil: "l13 l14 l16 l18 l15 l17 s4 s6",
  tree: "b37 b38 b40 b42 b39 b41 s2 s4",
  whale: "s8 s24 l22 s23 l21 l26 s14 l25",
};
const ways: Readonly<Record<string, Way>> = { s: "star", b: "belt", l: "long" };
export const readPlans = (text: string): Plan[] => text.split(" ").map((plan) => ({ way: ways[plan[0]], root: Number(plan.slice(1)) }));
export const writePlans = (plans: readonly Plan[]): string => plans.map(({ way, root }) => way[0] + root).join(" ");
