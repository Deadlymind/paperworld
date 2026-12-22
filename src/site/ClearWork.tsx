"use client";
import { useState } from "react";
import { removeKey } from "@/kit";
import { asideOf } from "@/kit/keep";
import { drafts, forget } from "./product";

/** Forgets every model this browser has kept, also the one from a second tab. */
export function ClearWork() {
  const [state, setState] = useState<"kept" | "cleared" | "refused">("kept");
  const clear = () => {
    forget();
    return Promise.all(drafts.flatMap((key) => [removeKey(key), removeKey(asideOf(key))])).then(
      () => setState("cleared"),
      () => setState("refused"),
    );
  };
  return (
    <div className="clear-work">
      <button type="button" className="button" onClick={() => void clear()}>
        Clear saved work
      </button>
      <p role="status">{state === "cleared" ? "This browser no longer keeps a model." : state === "refused" ? "This browser does not let the page reach its storage. Clear the site data in the browser settings instead." : ""}</p>
    </div>
  );
}
