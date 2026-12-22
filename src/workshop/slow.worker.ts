// The slow work, away from the page: reading large models and finding the best way onto the paper.
import { type Opened, openFile } from "@/engine/open";
import { type Layout, layOut, type Making, tallestOnOne } from "@/engine/sheets";
import { ModelError } from "@/engine/skin";
import { type ShapeRef, solidFor } from "@/engine/solids";

export type Work = {
  open: { ask: { file: File }; answer: Opened };
  layout: { ask: { shape: ShapeRef; making: Making }; answer: Layout };
  tallest: { ask: { shape: ShapeRef; making: Making; low: number; high: number }; answer: number | undefined };
};
export type Task = keyof Work;
export type Ask = { [T in Task]: { id: number; task: T } & Work[T]["ask"] }[Task];
export type Answer = { id: number } & ({ progress: number } | { done: Work[Task]["answer"] } | { refused: string; values?: Record<string, string | number> });

const say = (answer: Answer) => self.postMessage(answer);

self.addEventListener("message", async ({ data }: MessageEvent<Ask>) => {
  const { id } = data;
  try {
    if (data.task === "open") say({ id, done: await openFile(data.file, (progress) => say({ id, progress })) });
    else if (data.task === "layout") say({ id, done: layOut(solidFor(data.shape), data.making) });
    else say({ id, done: tallestOnOne(solidFor(data.shape), data.making, data.low, data.high) });
  } catch (error) {
    say(error instanceof ModelError ? { id, refused: error.message, values: error.values } : { id, refused: "" });
  }
});
