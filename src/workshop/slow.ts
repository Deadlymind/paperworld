// Asks the worker, and does the work here when this browser refuses workers.
import { type Opened, openFile } from "@/engine/open";
import { layOut, tallestOnOne } from "@/engine/sheets";
import { ModelError } from "@/engine/skin";
import { solidFor } from "@/engine/solids";
import type { Answer, Ask, Task, Work } from "./slow.worker";

const start = (): Worker => new Worker(new URL("./slow.worker.ts", import.meta.url), { type: "module" });

let shared: Worker | null | undefined;
let last = 0;
const waiting = new Map<number, { done: (answer: never) => void; fail: (error: Error) => void }>();

/** One worker for all layouts. It stays, since every change of size needs it again. */
function helper(): Worker | null {
  if (shared !== undefined) return shared;
  try {
    const worker = start();
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      const one = waiting.get(data.id);
      waiting.delete(data.id);
      if (!one) return;
      if ("done" in data) one.done(data.done as never);
      else if ("refused" in data) one.fail(new ModelError(data.refused, data.values));
    };
    worker.onerror = () => {
      // The worker never came up. Whoever waits is served here instead.
      worker.terminate();
      shared = null;
      for (const one of waiting.values()) one.fail(new Error("No worker"));
      waiting.clear();
    };
    shared = worker;
  } catch {
    shared = null;
  }
  return shared;
}

function ask<T extends "layout" | "tallest">(task: T, question: Work[T]["ask"], here: () => Work[T]["answer"]): Promise<Work[T]["answer"]> {
  const worker = helper();
  if (!worker) return new Promise((resolve) => setTimeout(() => resolve(here()), 0));
  last += 1;
  const id = last;
  return new Promise<Work[T]["answer"]>((done, fail) => {
    waiting.set(id, { done, fail });
    worker.postMessage({ id, task, ...question } as unknown as Ask);
  }).catch((error) => {
    if (error instanceof ModelError) throw error;
    return here();
  });
}

export const findLayout = (question: Work["layout"]["ask"]) => ask("layout", question, () => layOut(solidFor(question.shape), question.making));
export const findTallest = (question: Work["tallest"]["ask"]) => ask("tallest", question, () => tallestOnOne(solidFor(question.shape), question.making, question.low, question.high));

/** Reads a 3D file on this page, a little at a time. */
function openHere(file: File, onProgress: (share: number | null) => void, signal: AbortSignal): Promise<Opened> {
  let since = performance.now();
  return openFile(
    file,
    (share) => {
      if (!signal.aborted) onProgress(share || null);
    },
    () => {
      signal.throwIfAborted();
      if (performance.now() - since < 12) return undefined;
      return new Promise((next) =>
        setTimeout(() => {
          since = performance.now();
          next();
        }, 0),
      );
    },
  );
}

/** Reads a 3D file in a worker of its own, so that it can be stopped at any moment. */
export function openModel(file: File, onProgress: (share: number | null) => void, signal: AbortSignal): Promise<Opened> {
  return new Promise((resolve, reject) => {
    const here = () => void openHere(file, onProgress, signal).then(resolve, reject);
    let worker: Worker;
    try {
      worker = start();
    } catch {
      here();
      return;
    }
    const finish = (then: () => void) => {
      worker.terminate();
      signal.removeEventListener("abort", stop);
      then();
    };
    const stop = () => finish(() => reject(signal.reason));
    signal.addEventListener("abort", stop);
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ("progress" in data) onProgress(data.progress || null);
      else if ("refused" in data) finish(() => reject(new ModelError(data.refused, data.values)));
      else finish(() => resolve(data.done as Opened));
    };
    // What goes wrong with the file comes as an answer. This worker never came up.
    worker.onerror = () => finish(here);
    worker.postMessage({ id: 0, task: "open", file } satisfies Extract<Ask, { task: Extract<Task, "open"> }>);
  });
}
