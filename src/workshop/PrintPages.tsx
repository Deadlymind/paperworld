"use client";
// What the printer gets: every sheet in real size, with nothing around it.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { build, type Design } from "@/engine/design";
import type { Matrix } from "@/engine/vec";
import { matrixText } from "@/engine/svg";
import { Marks } from "@/paper/Marks";
import { titleOf } from "@/words";
import { printedPages } from "./exports";

const upright: Matrix = [1, 0, 0, 1, 0, 0];

function Pages({ design }: { design: Design }) {
  // Worked out here and now, so that the printer never gets the sheets of a moment ago.
  const pages = useMemo(() => printedPages(build(design)), [design]);
  const [first] = pages;
  const full = design.paper === "Full";
  // Printers take one size of paper, so a sheet that lies on its side is turned.
  const [w, h] = full ? [first.w, first.h] : [Math.min(first.w, first.h), Math.max(first.w, first.h)];
  return (
    <div id="print-portal">
      <style>{`@page { size: ${w}mm ${h}mm; margin: 0 }`}</style>
      {pages.map((page, index) => (
        <div key={`${index}/${page.w}`} className="printed" style={{ width: `${w}mm`, height: `${h - 0.2}mm` }}>
          <svg viewBox={`0 0 ${w} ${h}`} width={`${w}mm`} height={`${h}mm`} aria-hidden="true" focusable="false" direction="ltr">
            <g transform={matrixText(!full && page.w > page.h ? [0, 1, -1, 0, w, 0] : upright)}>
              <Marks marks={page.marks} />
            </g>
          </svg>
        </div>
      ))}
    </div>
  );
}

/** Waits for the print window, however it was opened, and puts the sheets in place of the page. */
export function PrintPages({ design }: { design: Design }) {
  const [printing, setPrinting] = useState(false);
  const title = useRef("");
  useEffect(() => {
    title.current = titleOf(design);
  }, [design]);
  useEffect(() => {
    let page = "";
    const before = () => {
      page ||= document.title;
      // The print window suggests the title as the name of the file.
      document.title = title.current;
      // The browser takes its picture of the page right after this event.
      flushSync(() => setPrinting(true));
    };
    const after = () => {
      if (page) document.title = page;
      page = "";
      setPrinting(false);
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return printing ? createPortal(<Pages design={design} />, document.body) : null;
}
