"use client";
// The model on the workbench: every change can be undone, the last state stays on this device,
// and models arrive from links, from the home page and from files.
import { useCallback, useEffect, useRef, useState } from "react";
import { cleanDesign, cleanText, type Design, firstDesign, fromCode, limits, toCode, withShape } from "@/engine/design";
import { ownShape, trianglesIn } from "@/engine/own";
import { ModelError } from "@/engine/skin";
import { type Draft, type History, readKey, removeKey, toast, useDraft, useHistory } from "@/kit";
import { t } from "@/i18n";
import { remember } from "@/site/product";
import { briefly, titleOf, written } from "@/words";
import { openModel } from "./slow";

/** A file on its way to becoming a model. `share` is null while it is still being read. */
export type Arriving = { name: string; share: number | null };
export type Work = {
  design: Design;
  history: History<Design>;
  draft: Draft;
  /** Changes parts of the design. A label joins the steps of one drag. */
  change: (part: Partial<Design> | ((now: Design) => Design), label?: string) => void;
  /** False until the last draft has been read and a link has been followed. */
  settled: boolean;
  arriving: Arriving | null;
  open: (file: File) => void;
  stop: () => void;
};

const linked = /^#m=([\w-]+)$/;

export function useWork(pick: () => void): Work {
  const history = useHistory<Design>(firstDesign);
  const { value: design, set, reset } = history;
  const [restored, setRestored] = useState(false);
  const [settled, setSettled] = useState(false);
  const [arriving, setArriving] = useState<Arriving | null>(null);
  const work = useRef<AbortController | null>(null);

  const draft = useDraft<Design>("workshop", restored || history.canUndo || history.canRedo ? design : null, (value) => {
    try {
      reset(cleanDesign(value));
      setRestored(true);
    } catch {
      // An own model that this version can no longer fold. The sample takes its place.
    }
  });

  const { savedAt } = draft;
  useEffect(() => {
    if (savedAt) remember();
  }, [savedAt]);

  const change = useCallback<Work["change"]>((part, label) => set((now) => (typeof part === "function" ? part(now) : { ...now, ...part }), label), [set]);

  const stop = useCallback(() => {
    work.current?.abort();
    work.current = null;
    setArriving(null);
  }, []);
  useEffect(() => stop, [stop]);

  const open = useCallback(
    (file: File) => {
      work.current?.abort();
      const mine = new AbortController();
      work.current = mine;
      const name = cleanText(file.name.replace(/\.(obj|stl)$/i, ""), limits.name);
      setArriving({ name: file.name, share: null });
      openModel(file, (share) => setArriving({ name: file.name, share }), mine.signal)
        .then(({ base, found }) => {
          const shape = ownShape(name, base);
          const now = trianglesIn(shape.mesh);
          set((before) => withShape(before, shape));
          toast.success(t("Opened {name}", { name: file.name }), now < found ? { description: t("Reduced from {found} to {count} triangles, so that it can be folded. Choose more or fewer under Shape.", { found: written(found), count: written(now) }), duration: 9000 } : undefined);
        })
        .catch((error: unknown) => {
          if (mine.signal.aborted) return;
          const reason = error instanceof ModelError && error.message ? t(error.message, error.values) : t("The browser ran out of room for this model. Reduce its faces in your 3D program first.");
          toast.error(t("{name} could not be opened", { name: file.name }), { description: reason, action: { label: t("Choose another file"), onClick: pick }, duration: 14_000 });
        })
        .finally(() => {
          if (work.current !== mine) return;
          work.current = null;
          setArriving(null);
        });
    },
    [set, pick],
  );

  // Links and files from the home page come after the last draft, so that undo leads back to it.
  const latest = useRef({ design, open });
  useEffect(() => {
    latest.current = { design, open };
  });
  const { ready } = draft;
  useEffect(() => {
    if (!ready) return;
    const arrive = (change?: HashChangeEvent) => {
      // The router may just now have put back the address of the link before this one.
      const { hash } = new URL(change?.newURL ?? location.href);
      const code = hash.match(linked)?.[1];
      const handed = hash === "#open";
      if (!code && !handed) return;
      window.history.replaceState(window.history.state, "", location.pathname + location.search);
      if (handed) {
        readKey<File>("handover")
          .then((file) => {
            void removeKey("handover");
            if (file) latest.current.open(file);
          })
          .catch(() => undefined);
        return;
      }
      const next = fromCode(code ?? "");
      if (!next) {
        toast.error(t("This link does not contain a complete model."), { description: t("Copy it again from the workshop where the model was made.") });
        return;
      }
      const { design: before } = latest.current;
      if (toCode(before) === toCode(next)) return;
      set(next);
      if (toCode(before) !== toCode(firstDesign)) toast(t("Opened {name}", { name: titleOf(next) }), { action: { label: t("Back to {name}", { name: briefly(titleOf(before)) }), onClick: () => set(before) } });
    };
    arrive();
    setSettled(true);
    window.addEventListener("hashchange", arrive);
    return () => window.removeEventListener("hashchange", arrive);
  }, [ready, set]);

  return { design, history, draft, change, settled, arriving, open, stop };
}
