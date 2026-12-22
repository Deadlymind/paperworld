"use client";
import { ClearWork } from "@/site/ClearWork";
import "@/site/doc.css";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="lost">
      <div>
        <h1>This page came apart</h1>
        <p>Something went wrong while it was put together. Try again first. If it happens every time, the saved model may be the reason: clear it and start afresh.</p>
        <div className="buttons">
          <button type="button" className="button button-main" onClick={reset}>
            Try again
          </button>
        </div>
        <ClearWork />
      </div>
    </section>
  );
}
