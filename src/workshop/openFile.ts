// Reads a 3D file and makes it foldable. The worker does this, or the page where no worker starts.
import { readModel } from "@/engine/files";
import { foldable, trianglesIn } from "@/engine/own";
import type { Mesh } from "@/engine/skin";

export type Opened = { base: Mesh; /** Triangles in the file. */ found: number };

/** `rest` is called after every step, so that a page can answer in between. */
export async function openFile(file: File, onProgress: (share: number) => void, rest?: () => Promise<void> | undefined): Promise<Opened> {
  const raw = await readModel(file);
  onProgress(0);
  const work = foldable(raw);
  let said = 0;
  for (;;) {
    const { done, value } = work.next();
    if (done) return { base: value, found: trianglesIn(raw) };
    if (value - said >= 0.01) {
      said = value;
      onProgress(value);
    }
    if (rest) await rest();
  }
}
