"use client";
import { useState, useSyncExternalStore } from "react";

const never = () => () => undefined;
/** For an element whose content the server has drawn and which React leaves alone. */
export const asItCame = { dangerouslySetInnerHTML: { __html: "" }, suppressHydrationWarning: true } as const;

/**
 * True while the picture that came with the page can stay as it is. Working all of them out
 * again while the page wakes up would keep it from answering. As soon as one of the
 * subjects is another one, the picture has to be drawn here.
 */
export function useKept(...subjects: readonly unknown[]): boolean {
  // Only true on the server and in the first drawing of a page that came from there.
  const waking = useSyncExternalStore(never, () => false, () => true);
  const [drawn, setDrawn] = useState(() => (waking && typeof window !== "undefined" ? subjects : null));
  const kept = drawn?.every((subject, index) => subject === subjects[index]) ?? false;
  if (drawn && !kept) setDrawn(null);
  return kept;
}
