import { pageMetadata } from "@/site/meta";
import "@/site/doc.css";

export const metadata = pageMetadata("/faq/", "FAQ", "Answers about paper, print size, 3D files, gluing and what happens to your models.");

const questions: readonly [string, string][] = [
  ["Which models work best?", "Closed shapes with a few large faces. Every face is cut, folded and glued by hand, so 60 faces are already a lot of work. Larger files are reduced to the number of faces you choose."],
  ["Why is my printed model too small?", "The print window has scaled it. Choose 100 % or “Actual size” instead of “Fit to page”, print again and measure the 50 mm line at the bottom of the sheet."],
  ["What do the numbers on the edges mean?", "Two edges with the same number are glued together. The numbers are also the order: start with 1 and finish with the highest."],
  ["Which edge goes under which?", "The edge with the white tab goes under the other one. Put glue on the tab, then press the coloured face onto it. If neither edge has a tab, there was no room for one: close it with tape from behind."],
  ["How do I make a model larger than one sheet?", "Set the height you want. The net is cut into parts that each fit on one sheet, with numbers where they meet. You can also keep it in one piece and tape the sheets together: where two of them meet, both have a dotted line with the same letter. Cut one sheet there and lay it on the line of the other. Or print on A3."],
  ["Can I use a cutting machine?", "Yes. Download the SVG file: colour, folds, cuts and notes are on separate layers, in real millimetres."],
  ["Can I print without colours?", "Yes. Switch on “Ink saver” under Paper. Only the lines and numbers are printed, ready for coloured paper or crayons."],
  ["Where are my files processed?", "In this browser tab. Your models are never uploaded."],
  ["Does it work without the internet?", "Yes. After the first visit the workshop also opens without a connection."],
  ["How do I keep my work?", "The last model stays in this browser. To keep more than one, copy a link to each model or save it as a file: STL and OBJ keep the shape, PDF and SVG the finished sheets."],
];

const facts = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: questions.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
};

export default function Page() {
  return (
    <article className="doc doc-questions">
      <script type="application/ld+json">{JSON.stringify(facts)}</script>
      <header className="doc-head">
        <h1>FAQ</h1>
        <p>Nothing here? Ask on GitHub, where the source code is too.</p>
        <a className="button" href="https://github.com/Deadlymind/paperworld/issues" target="_blank" rel="noreferrer">
          Ask a question
        </a>
      </header>
      <div className="flaps">
        {questions.map(([question, answer], index) => (
          <details key={question} open={index === 0}>
            <summary>
              <h2>{question}</h2>
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </article>
  );
}
