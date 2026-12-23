import { dashes } from "@/engine/draw";
import { CutOut, Finished, Glued, HalfFolded, Ruler } from "@/site/GuideFigures";
import { pageMetadata } from "@/site/meta";
import "@/site/doc.css";

export const metadata = pageMetadata("/guide/", "How it works", "Print a paper model at the right size, cut it out, fold it and glue it edge by edge.");

const Line = ({ dash }: { dash: readonly number[] }) => (
  <svg viewBox="0 0 24 2" width={96} height={8} aria-hidden="true" focusable="false">
    <path d="M0 1H24" stroke="currentColor" strokeWidth={0.5} strokeDasharray={dash.join(" ")} />
  </svg>
);

export default function Page() {
  return (
    <article className="doc">
      <header className="doc-head">
        <h1>How it works</h1>
        <p>Follow one paper house from the screen to the shelf. You need a printer, scissors, a ruler and paper glue.</p>
      </header>

      <ol className="leaflet">
        <li>
          <div className="leaflet-words">
            <h2>Choose a model</h2>
            <p>Pick a shape, grow a rock from a number or open your own STL or OBJ file. Colour the faces and set the finished height. You always see how many sheets it takes.</p>
            <a className="button button-main" href="/editor/">
              Open the workshop
            </a>
          </div>
          <div className="leaflet-picture">
            <Finished />
          </div>
        </li>
        <li>
          <div className="leaflet-words">
            <h2>Print at actual size</h2>
            <p>In the print window choose 100 % or “Actual size”, not “Fit to page”. Then measure the line at the bottom of the sheet. If it is 50 mm long, every edge will fit.</p>
          </div>
          <div className="leaflet-picture">
            <Ruler />
          </div>
        </li>
        <li>
          <div className="leaflet-words">
            <h2>Cut along the solid line</h2>
            <p>Cut around the coloured faces and their white glue tabs. The colour runs a little over the line, so a cut that is slightly off leaves no white rim.</p>
          </div>
          <div className="leaflet-picture">
            <CutOut />
          </div>
        </li>
        <li>
          <div className="leaflet-words">
            <h2>Score, then fold</h2>
            <p>Draw along the broken lines with a ruler and an empty ballpoint pen. The paper then folds exactly there.</p>
            <dl className="folds">
              <div>
                <dt>
                  <Line dash={dashes.away} />
                </dt>
                <dd>Fold away from you</dd>
              </div>
              <div>
                <dt>
                  <Line dash={dashes.towards} />
                </dt>
                <dd>Fold towards you</dd>
              </div>
            </dl>
          </div>
          <div className="leaflet-picture">
            <HalfFolded />
          </div>
        </li>
        <li>
          <div className="leaflet-words">
            <h2>Glue in the order of the numbers</h2>
            <p>Two edges with the same number belong together. Start with number 1. Where neither of them has a white tab, close them with tape. The gluing guide in the workshop shows every step, and you can print it too.</p>
          </div>
          <div className="leaflet-picture">
            <Glued />
          </div>
        </li>
      </ol>

      <div className="doc-more">
        <section>
          <h2>Which paper to use</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Finished height</th>
                <th scope="col">Paper</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Up to 70 mm</td>
                <td>Good printer paper, 100 to 120 g/m²</td>
              </tr>
              <tr>
                <td>70 to 180 mm</td>
                <td>Thin card, 160 to 200 g/m²</td>
              </tr>
              <tr>
                <td>More than 180 mm</td>
                <td>Card, 200 to 250 g/m². Check what your printer can feed.</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section>
          <h2>Your own 3D files</h2>
          <p>Open STL or OBJ files of up to 60 MB. Dents, holes and open sides are fine, and walls inside the model are left out. A model with thousands of triangles is reduced to the number of faces you choose, because each one has to be folded by hand.</p>
        </section>
        <section>
          <h2>Cutting machines</h2>
          <p>The SVG file keeps colour, folds, cuts and notes on separate layers and is drawn in real millimetres. Send the fold layer to the scoring pen and the cut layer to the knife.</p>
        </section>
      </div>
    </article>
  );
}
