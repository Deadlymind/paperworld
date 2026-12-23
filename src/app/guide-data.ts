export const guide = {
  kind: "Paper models",
  input: "OBJ",
  output: "PDF, SVG, PNG",
  steps: [
    "Pick a solid or open a supported convex OBJ model.",
    "Inspect the seams and glue tabs in the unfolded pattern.",
    "Print at actual size, cut the outline and match the numbered seams.",
  ],
  question: "Which models work best?",
  answer:
    "Use simple, closed convex shapes. Small faces and complex meshes can be difficult to assemble by hand.",
} as const;
