"use client";
// Always at the bottom: how much paper it takes, and the way to the printer.
import { ChevronUp, Download, Printer } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Model } from "@/engine/design";
import { guideCount } from "@/engine/print";
import { plural } from "@/i18n";
import { SendMenu } from "@/kit";
import { useLocale } from "@/use-locale";
import { sheetCount, usedPaper } from "@/words";
import { type Format, formats } from "./exports";

/** True once something has taken long enough to be worth a word. While a slider moves, that would only flicker. */
function useSlow(busy: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 300);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [busy]);
  return busy && slow;
}

type Props = {
  model: Model;
  busy: boolean;
  /** The file that is being made right now. */
  making: Format | null;
  onPrint: () => void;
  onSave: (format: Format) => void;
  onSend: () => Promise<File[]>;
};

export function PrintBar({ model, busy, making, onPrint, onSave, onSend }: Props) {
  useLocale();
  const id = useId();
  const menu = useRef<HTMLFieldSetElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { pages, use } = model.layout;
  const { design } = model;
  const waiting = useSlow(busy);
  const place = () => {
    const box = button.current?.getBoundingClientRect();
    const sheet = menu.current;
    if (!box || !sheet) return;
    // Above the button, or below it where the page has moved the button up. In a low window the menu scrolls.
    const above = box.top - 18;
    const below = window.innerHeight - box.bottom - 18;
    const isUp = above >= Math.min(below, sheet.scrollHeight);
    sheet.style.maxHeight = `${Math.max(120, isUp ? above : below)}px`;
    sheet.style.insetBlockStart = isUp ? "auto" : `${box.bottom + 10}px`;
    sheet.style.insetBlockEnd = isUp ? `${window.innerHeight - box.top + 10}px` : "auto";
    sheet.style.left = `${Math.min(Math.max(8, box.right - sheet.offsetWidth), window.innerWidth - sheet.offsetWidth - 8)}px`;
  };
  return (
    <section className="print-bar" aria-label="Print and save">
      <p className="paper-count" aria-live="polite" aria-busy={busy}>
        <strong>{sheetCount(pages.length, design.paper)}</strong>
        <span>
          {waiting ? "Laying out the sheets" : usedPaper(use)}
          {design.guide && !waiting ? <i>{plural(guideCount(model), "and {count} page of the guide", "and {count} pages of the guide")}</i> : null}
        </span>
      </p>
      <div className="print-buttons">
        <button ref={button} type="button" className="button save-button" popoverTarget={id} aria-busy={making !== null}>
          <Download size={20} strokeWidth={2} aria-hidden="true" />
          <span>{making ? "Making the file" : "Save as"}</span>
          <ChevronUp size={18} strokeWidth={2} aria-hidden="true" />
        </button>
        <fieldset ref={menu} id={id} popover="auto" className="save-menu" aria-label="Save as" onToggle={(event) => (event.newState === "open" ? place() : undefined)}>
          {(Object.keys(formats) as Format[]).map((format) => (
            <button
              key={format}
              type="button"
              disabled={making !== null}
              onClick={() => {
                menu.current?.hidePopover();
                onSave(format);
              }}
            >
              <strong>{formats[format].title}</strong>
              <span>{formats[format].about}</span>
            </button>
          ))}
          <SendMenu like={{ name: "model.pdf", type: "application/pdf" }} make={onSend} className="send-button" />
        </fieldset>
        <button type="button" className="button button-main print-button" onClick={onPrint}>
          <Printer size={22} strokeWidth={2} aria-hidden="true" />
          Print
        </button>
      </div>
    </section>
  );
}
