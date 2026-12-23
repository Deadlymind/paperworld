import { DesignNote } from "@/design/DesignSwitch";
import { ClearWork } from "@/site/ClearWork";
import { pageMetadata } from "@/site/meta";
import "@/site/doc.css";

export const metadata = pageMetadata("/privacy/", "Privacy", "Your models stay on your device. What this browser remembers and how to clear it.");

export default function Page() {
  return (
    <article className="doc doc-privacy">
      <header className="doc-head">
        <h1>Privacy</h1>
        <p>Your models never leave your device. There is no account, and nobody counts your clicks.</p>
      </header>
      <div className="notes">
        <section>
          <h2>Files stay on your device</h2>
          <p>Files that you open are read, unfolded and exported in this browser tab. Nothing is uploaded, and the workshop also runs without a connection.</p>
        </section>
        <section>
          <h2>What this browser keeps</h2>
          <p>Your language, light or dark colours and the model you are working on. That way you can close the tab and carry on later. The storage of this browser is the only place it exists.</p>
          <DesignNote />
          <ClearWork />
        </section>
        <section>
          <h2>Links to a model</h2>
          <p>When you copy a link, the model is written into the address after the # sign. Browsers do not send that part to the server. Whoever gets the link can open the model, including the words on its faces.</p>
        </section>
        <section>
          <h2>Exported files</h2>
          <p>A file that you save holds the model and, where the format has room for them, its name and the words on its faces. It says nothing about you or your computer.</p>
        </section>
      </div>
    </article>
  );
}
