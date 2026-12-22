import type { Metadata } from "next";
import { EmptySheet } from "@/site/GuideFigures";
import "@/site/doc.css";

export const metadata: Metadata = {
  title: { absolute: "Page not found · PaperWorld" },
  description: "Somebody has already cut this page out.",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <section className="lost">
      <div>
        <h1>Page not found</h1>
        <p>Somebody has already cut this page out.</p>
        <div className="buttons">
          <a className="button button-main" href="/editor/">
            Open the workshop
          </a>
          <a className="button" href="/">
            Home
          </a>
        </div>
      </div>
      <EmptySheet />
    </section>
  );
}
