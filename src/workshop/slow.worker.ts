// The slow work, away from the page: reading large models and finding the best way onto the paper.
import { readModel } from "@/engine/files";
import { type Mesh, ModelError } from "@/engine/mesh";
import { foldable, trianglesIn } from "@/engine/own";
import { type Layout, layOut, type Making, tallestOnOne } from "@/engine/sheets";
import { type ShapeRef, solidFor } from "@/engine/solids";

export type Work = {
  open: { ask: { file: File }; answer: { base: Mesh; found: number } };
  layout: { ask: { shape: ShapeRef; making: Making }; answer: Layout };
  tallest: { ask: { shape: ShapeRef; making: Making; low: number; high: number }; answer: number | undefined };
};
export type Task = keyof Work;
export type Ask = { [T in Task]: { id: number; task: T } & Work[T]["ask"] }[Task];
export type Answer = { id: number } & ({ progress: number } | { done: Work[Task]["answer"] } | { refused: string; values?: Record<string, string | number> });

const say = (answer: Answer) => self.postMessage(answer);

async function open(id: number, file: File): Promise<Work["open"]["answer"]> {
  const raw = await readModel(file);
  say({ id, progress: 0 });
  const work = foldable(raw);
  let said = 0;
  for (;;) {
    const { done, value } = work.next();
    if (done) return { base: value, found: trianglesIn(raw) };
    if (value - said < 0.01) continue;
    said = value;
    say({ id, progress: value });
  }
}

self.addEventListener("message", async ({ data }: MessageEvent<Ask>) => {
  const { id } = data;
  try {
    if (data.task === "open") say({ id, done: await open(id, data.file) });
    else if (data.task === "layout") say({ id, done: layOut(solidFor(data.shape), data.making) });
    else say({ id, done: tallestOnOne(solidFor(data.shape), data.making, data.low, data.high) });
  } catch (error) {
    say(error instanceof ModelError ? { id, refused: error.message, values: error.values } : { id, refused: "" });
  }
});
