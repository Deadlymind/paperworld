# PaperWorld

![The home page of PaperWorld: a paper globe with dotted continents rises from the white sheet it was cut from, between coloured sheets of paper on a sky blue table](.github/screenshot.jpg)

**[paperworld.deadlymind.com](https://paperworld.deadlymind.com)**

Turns a solid into a sheet of paper: something to print, cut out, fold along the broken lines and glue edge by edge until it stands on the shelf. Everything happens in the browser. There is no account and no upload.

## What it does

- **Pull a model apart.** The faces open along the folds they really have, down to the flat net and back. The net on the table is the one that will be printed.
- **19 shapes, rocks and gems.** From a cube to a fir tree and a whale. Many take more sides or points. Rocks and cut gems grow from a number, and the same number grows the same one on every device.
- **Your own 3D files.** Opens STL and OBJ up to 60 MB, with dents, holes and open sides. A model with thousands of triangles is reduced to as many faces as you are willing to glue.
- **Model and sheets, linked.** Point at an edge and its partner lights up on the model and on paper, with the number of the sheet it is on.
- **Order of gluing.** Worked out for every net and shown step by step: which folds to make and which two edges meet. It prints as a guide with a picture of every step.
- **Papers and patterns.** Four papers in any colour, six ready palettes, and stripes, dots, stars, checks or the continents in dots. Every face can have its own paper, pattern and a word.
- **Real sizes.** Finished height from 30 to 300 mm on A4, US Letter or A3. A large model is cut into parts that each fit on a sheet, or stays in one piece over sheets that are taped together: every joint has a line with a letter on both sheets. The number of sheets is always in view.
- **Prints and files.** Print directly, or save a PDF with real outlines, an SVG with colour, folds, cuts and notes on separate layers for cutting machines, a PNG, or the solid as STL or OBJ. Every model that did not come from a file also fits into a link.

It works with mouse, touch and keyboard (press `?` for the shortcuts, Ctrl K for all commands), in light and dark, in 20 languages, and without a connection once it has been opened. The last model is still there on the next visit.

Every face is cut, folded and glued by hand, so own files are reduced to 400 faces at most, and 60 are already a lot of work. Three faces cannot meet at one edge, since no sheet of paper can do that; the app says so when a file asks for it. The numbers in the SVG file are text, so they look different on a computer without the typeface.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and this new one. The button in the header changes between them, and a cookie remembers the choice. The branch `new-design` holds the finished state of the new design, [`main`](https://github.com/Deadlymind/paperworld/tree/main) the classic one. `.github/workflows/publish.yml` on `main` builds both and publishes them together, and `src/design/` explains how the change works.

The classic design keeps no models, so there is nothing to take over from it. Links to a model can only be read by the new design. They open in it, whichever design somebody uses.

## Privacy

The app is a folder of static files. There is no server that could receive a model, no account and no statistics. The last model and the settings stay in the storage of your browser until you clear them on the [privacy page](https://paperworld.deadlymind.com/privacy/). The one cookie there is remembers the design if you change it.

## How it is built

[Next.js](https://nextjs.org) as a static export, React, TypeScript and plain CSS. There is no library for 3D, for PDF or for SVG: everything from the solid to the printed sheet is in `src/engine`, as plain functions with unit tests.

```
src/engine/    Solids, nets, sheets, order of gluing, patterns, drawing, STL, OBJ, SVG and PDF
src/workshop/  The tool: model, sheets, gluing, panels, printing and saving
src/home/      The table on the front page and its sheets: the same engine
src/paper/     Folded and flat paper as React components, sliders and swatches
src/site/      Header, footer, guide figures and metadata
src/design/    The button that changes between the two designs
src/app/       Pages and languages
src/kit/       Shared by all Loadout apps: palette, storage, files, sending work between apps
e2e/           Tests that use the built site in a real browser
```

Parts that may be worth a look:

- **`unfold.ts` finds the net and the order of gluing.** It grows up to 120 nets, starting from different faces in three ways, prefers the compact ones where every edge has room for a tab, and turns the paper so that the top of the model is up. A tab is never larger than the face it will lie under. The order of gluing always takes the seam that needs the fewest new folds, next to the last one if possible, so the model closes like a zip. A model in several parts grows part by part: one edge adds a part, which is glued all the way round before the next one comes. The answers for the built-in shapes are kept in `plans.ts`, so the front page need not search, and a test searches again to see that they still hold.
- **`scene.ts` draws paper without WebGL.** Every face is an SVG outline. Which one lies in front is decided for each pair that overlaps and then sorted, because middles alone put large faces in front of small ones. The picture stays sharp at any zoom, in print too.
- **`draw.ts` makes one list of outlines and texts in millimetres**, and screen, printer, SVG and PDF all draw that list. The screen cannot show anything that the printer would not print. 6 and 9 get a line below, because paper can be turned upside down.
- **`exact.ts` has its own sine.** Browsers may round theirs differently in the last digit, which is enough to choose another of two equally good nets. With plain arithmetic, a link unfolds the same way everywhere, and the page can be drawn before any script has loaded.
- **`skin.ts` makes order in files from 3D programs.** Points at the same place become one, every face looks outwards, walls inside the body go, and bodies that only touch along an edge are taken apart. **`simplify.ts`** then pulls together the edge that changes the shape least, until few enough faces are left. Reading files and laying out sheets happen in a worker, so the page never waits.
- **`pdf.ts`** writes vector pages without a library. Letters that the built-in PDF font does not have become sharp stencils, so a title in Arabic or Japanese prints as well.

## Development

Node.js 26 and npm 12.

```bash
npm ci
npm run dev      # http://localhost:3000
npm run check    # lint, types, unit tests and the static build in out/
npm run e2e      # the built site in a real browser, after npm run build
```

A push to `main` builds both designs, tries them in a browser and publishes them.

PaperWorld is part of [Loadout](https://deadlymind.com/en/loadout), a set of free tools that run in the browser.
