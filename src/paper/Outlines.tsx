"use client";
// Outlines that several drawings of a page have in common. A pattern of dots is long, and the front page
// shows the globe seven times. So the page holds each outline once, and the drawings point at it.
import { createContext, type ReactNode, useState } from "react";
import { asItCame, useKept } from "./kept";

/** From the outline to the id under which the page holds it. */
export const Outlines = createContext<ReadonlyMap<string, string>>(new Map());

/** For shorter ones the detour would cost more than it saves. */
const long = 200;

function numbered(outlines: readonly string[]): ReadonlyMap<string, string> {
  const ids = new Map<string, string>();
  for (const outline of outlines) if (outline.length > long && !ids.has(outline)) ids.set(outline, `outline-${ids.size}`);
  return ids;
}

/**
 * Shares outlines as they are at the start. The browser only asks for the `live` ones. The others
 * belong to drawings that stay as they came, so it need not work them out.
 */
export function SharedOutlines({ live, others, children }: { live: () => readonly string[]; others: () => readonly string[]; children: ReactNode }) {
  const [ids] = useState(() => numbered(typeof window === "undefined" ? [...live(), ...others()] : live()));
  const kept = useKept();
  return (
    <Outlines value={ids}>
      {kept ? (
        <svg aria-hidden="true" {...asItCame} />
      ) : (
        <svg aria-hidden="true" style={{ display: "none" }}>
          {[...ids].map(([outline, id]) => (
            <path key={id} id={id} d={outline} />
          ))}
        </svg>
      )}
      {children}
    </Outlines>
  );
}
