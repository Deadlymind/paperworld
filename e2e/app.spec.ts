// What people come for: open a model, change it, print or save it, and find it again.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { type Download, expect, type Locator, type Page, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { build, type Design, firstDesign, fromCode, type Model, toCode, withShape } from "../src/engine/design";
import { pagesWith } from "../src/engine/hit";
import type { Side } from "../src/engine/unfold";
import { type Point, through } from "../src/engine/vec";
import { overflow, settle, shoot, sizes, watch } from "./site";

const mm = 72 / 25.4;
const [wide, laptop, upright, narrow] = [{ width: 1920, height: 1080 }, { width: 1024, height: 768 }, { width: 768, height: 1024 }, { width: 360, height: 740 }];
const count = (page: Page) => page.locator(".paper-count strong");
const tab = (page: Page, name: string) => page.getByRole("tab", { name });
const shape = (page: Page, name: string) => page.getByRole("tabpanel").getByRole("button", { name, exact: true });
const nameField = (page: Page) => page.getByRole("textbox", { name: "Name of the model" });
const sheets = (page: Page) => page.locator(".sheets .paper");
const table = (page: Page) => page.locator(".half-model .board");

/** Waits until the sheets belong to the last change. */
const laidOut = (page: Page) => expect(page.locator(".paper-count")).toHaveAttribute("aria-busy", "false");
/** Waits until the messages have arrived and none of them lies on the last settings of the panel. */
async function settingsFree(page: Page): Promise<void> {
  const covering = () =>
    page.evaluate(() => {
      const foot = document.querySelector(".panel-foot")?.getBoundingClientRect();
      const messages = [...document.querySelectorAll(".k-toast")];
      if (!foot || !messages.length || messages.some((message) => message.getAnimations().length)) return "not there yet";
      return messages.filter((message) => {
        const { top, right, bottom, left } = message.getBoundingClientRect();
        return top < foot.bottom && bottom > foot.top && left < foot.right && right > foot.left;
      }).length;
    });
  await expect.poll(covering).toBe(0);
}
/** A long name leaves room for everything beside it. */
async function toolsInView(page: Page): Promise<void> {
  for (const name of ["Undo", "Redo", "Open file", "Copy link"]) await expect(page.locator(".toolbar").getByRole("button", { name })).toBeInViewport({ ratio: 1 });
}
/** Waits until a picture has stopped moving, and returns it. */
async function atRest(picture: Locator): Promise<string> {
  let last = "";
  await expect
    .poll(
      async () => {
        const before = last;
        last = await picture.innerHTML();
        return last === before;
      },
      { intervals: [150] },
    )
    .toBe(true);
  return last;
}

async function open(page: Page, address = "/editor/"): Promise<void> {
  await page.goto(address);
  await settle(page);
  await expect(count(page)).toContainText("sheet");
}
async function saveAs(page: Page, name: string): Promise<Download> {
  await page.getByRole("button", { name: "Save as" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("group", { name: "Save as" }).getByRole("button", { name: new RegExp(`^${name}`) }).first().click()]);
  return download;
}
const bytesOf = async (download: Download) => readFileSync(await download.path());

/** Where a point of the net is on screen, for the tests that point at paper. */
async function onSheet(page: Page, model: Model, face: number, point: Point, index = 0): Promise<{ sheet: Locator; position: { x: number; y: number } }> {
  const sheet = sheets(page).nth(index);
  const { w, placements } = model.layout.pages[index];
  const at = placements.find(({ part }) => part === model.net.faces[face].part)?.at;
  const box = await sheet.boundingBox();
  if (!at || !box) throw new Error("not on this sheet");
  const [x, y] = through(at, point);
  return { sheet, position: { x: (x * box.width) / w, y: (y * box.width) / w } };
}
const middleOf = ({ a, b }: Side): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const centreOf = (poly: readonly Point[]): Point => [poly.reduce((sum, [x]) => sum + x, 0) / poly.length, poly.reduce((sum, [, y]) => sum + y, 0) / poly.length];

/** A ball with waves, as a scanner or a 3D program would write it. */
function wavyBall(rings: number, stl: boolean): Buffer {
  const around = rings * 2;
  const place = (ring: number, step: number) => {
    const [a, b] = [(Math.PI * ring) / rings, (2 * Math.PI * step) / around];
    const reach = 30 * (1 + 0.16 * Math.sin(5 * a) * Math.cos(3 * b));
    return [Math.sin(a) * Math.cos(b) * reach, -Math.cos(a) * reach, Math.sin(a) * Math.sin(b) * reach];
  };
  const triangles: number[][][] = [];
  for (let ring = 0; ring < rings; ring += 1) {
    for (let step = 0; step < around; step += 1) {
      const [p, q, r, s] = [place(ring, step), place(ring + 1, step), place(ring + 1, step + 1), place(ring, step + 1)];
      if (ring < rings - 1) triangles.push([p, q, r]);
      if (ring > 0) triangles.push([p, r, s]);
    }
  }
  if (!stl) return Buffer.from(`${triangles.flatMap((triangle) => triangle.map((point) => `v ${point.map((value) => value.toFixed(4)).join(" ")}`)).join("\n")}\n${triangles.map((_, i) => `f ${i * 3 + 1} ${i * 3 + 2} ${i * 3 + 3}`).join("\n")}\n`);
  const file = Buffer.alloc(84 + triangles.length * 50);
  file.writeUInt32LE(triangles.length, 80);
  triangles.forEach((triangle, i) => triangle.flat().forEach((value, k) => file.writeFloatLE(value, 84 + i * 50 + 12 + k * 4)));
  return file;
}

test("change a model, undo, save it and find it again", async ({ page }) => {
  const problems = watch(page);
  await open(page);
  await expect(nameField(page)).toHaveAttribute("placeholder", "Globe");
  await expect(count(page)).toHaveText("1 sheet of A4");
  await shoot(page, "workshop");

  await shape(page, "Whale").click();
  await expect(nameField(page)).toHaveAttribute("placeholder", "Whale");
  await tab(page, "Paper").click();
  await page.getByRole("spinbutton", { name: "Finished height" }).fill("160");
  await laidOut(page);
  await expect(count(page)).toHaveText(/^\d+ sheets of A4$/);
  const many = await count(page).innerText();
  expect(Number(many.match(/^\d+/)?.[0])).toBe(await sheets(page).count());
  await shoot(page, "workshop-paper");
  await page.getByRole("radio", { name: "A3" }).check({ force: true });
  await expect(count(page)).toContainText("A3");

  await nameField(page).fill("Moby the second");
  await nameField(page).press("Enter");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(nameField(page)).toHaveValue("");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(count(page)).toHaveText(many);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(count(page)).toContainText("A3");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(nameField(page)).toHaveValue("Moby the second");

  const pdf = await saveAs(page, "Download PDF");
  expect(pdf.suggestedFilename()).toBe("Moby the second.pdf");
  await expect(page.getByText("Saved Moby the second.pdf")).toBeVisible();
  // The message leaves the buttons free.
  await page.getByRole("button", { name: "Save as" }).click({ trial: true });
  await page.waitForTimeout(300);
  await shoot(page, "workshop-saved");
  const file = await PDFDocument.load(await bytesOf(pdf));
  expect(file.getTitle()).toBe("Moby the second");
  expect(file.getPageCount()).toBe(await sheets(page).count());
  const { width, height } = file.getPage(0).getSize();
  expect([Math.min(width, height), Math.max(width, height)].map(Math.round)).toEqual([297 * mm, 420 * mm].map(Math.round));

  await expect(page.getByText("Kept in this browser")).toBeVisible();
  await page.reload();
  await expect(nameField(page)).toHaveValue("Moby the second");
  await expect(count(page)).toContainText("A3");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  expect(problems).toEqual([]);
});

test("point at an edge, and its partner lights up on the model and on paper", async ({ page }) => {
  await open(page);
  const model = build(firstDesign);
  const seam = model.net.seams[6];
  const note = page.locator(".edge-note");
  const badges = (where: string) => page.locator(`${where} svg text`, { hasText: new RegExp(`^${seam.number}$`) });
  const printed = await badges(".sheets").count();
  for (const end of seam.ends) {
    const { sheet, position } = await onSheet(page, model, end.face, middleOf(end));
    await sheet.hover({ position });
    await expect(note).toContainText(`Edge ${seam.number} is`);
    await expect(badges(".sheets")).toHaveCount(printed + 2);
  }
  const { sheet, position } = await onSheet(page, model, seam.ends[0].face, middleOf(seam.ends[0]));
  await sheet.click({ position });
  await page.mouse.move(700, 80);
  // Pressed, it stays lit.
  await expect(note).toContainText(`Edge ${seam.number} is`);
  await expect(badges(".half-model .board").last()).toBeAttached();
  await page.waitForTimeout(500);
  await shoot(page, "workshop-edge");
  await page.keyboard.press("Escape");
  await expect(note).toContainText("Point at an edge");

  // The same from the model: some edge lies under a line across it.
  const box = await table(page).boundingBox();
  if (!box) throw new Error("no table");
  let seen = "";
  for (let x = 0.3; x < 0.7 && !seen; x += 0.01) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * 0.5);
    seen = (await note.innerText()).match(/^(Edge|This fold)/)?.[0] ?? "";
  }
  expect(seen).not.toBe("");
});

test("colour one face and write on it", async ({ page }) => {
  await open(page);
  const model = build(firstDesign);
  const { id, poly } = model.net.faces[7];
  const { sheet, position } = await onSheet(page, model, id, centreOf(poly));
  await sheet.click({ position });
  await expect(tab(page, "Colour")).toHaveAttribute("aria-selected", "true");
  const scope = page.getByRole("combobox", { name: "What to colour" });
  await expect(scope).toHaveValue(String(id));
  await page.getByRole("textbox", { name: "Face label" }).fill("Atlantis 🐋");
  await page.getByRole("tabpanel").getByRole("radio", { name: "Stars" }).check({ force: true });
  await expect(sheet.locator("text", { hasText: "Atlantis" })).toBeAttached();
  await page.waitForTimeout(450);
  await shoot(page, "workshop-face");

  // The next face, by keyboard alone.
  await page.getByRole("button", { name: "Next face" }).press("Enter");
  await expect(scope).toHaveValue(String(id + 1));
  await scope.selectOption({ label: "All faces" });
  await page.getByRole("radio", { name: "Marine" }).check({ force: true });
  await page.getByRole("button", { name: "Rotate palette" }).click();

  const svg = (await bytesOf(await saveAs(page, "Download SVG"))).toString("utf8");
  // The net of a globe is wide, so its sheet lies on its side.
  expect(svg).toContain('width="297mm" height="210mm"');
  expect(svg).toContain("Atlantis");
  expect(svg).toContain("#98ded6");
  expect(svg.match(/<g [^>]*id="/g)?.length).toBeGreaterThanOrEqual(4);

  await scope.selectOption(String(id));
  await page.getByRole("button", { name: "Reset face" }).click();
  await expect(sheet.locator("text", { hasText: "Atlantis" })).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(sheet.locator("text", { hasText: "Atlantis" })).toBeAttached();
});

test("glue it together step by step, and print the guide as well", async ({ page }) => {
  await open(page);
  await tab(page, "Gluing").click();
  const words = page.locator(".step-words");
  await expect(words).toContainText("the number 1.");
  await page.getByRole("button", { name: "Glue this edge" }).click();
  await expect(words).toContainText("the number 2.");
  await page.locator("body").press("Space");
  await expect(words).toContainText("the number 3.");
  await page.getByRole("button", { name: "Step 7", exact: true }).click();
  await expect(words).toContainText("the number 7.");
  await page.waitForTimeout(600);
  await shoot(page, "workshop-gluing");
  const steps = build(firstDesign).net.steps.length;
  await page.getByRole("button", { name: `Step ${steps}`, exact: true }).click();
  await page.getByRole("button", { name: "Glue this edge" }).click();
  await expect(words).toHaveText(`Finished after ${steps} edges.`);
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(words).toContainText("the number 1.");

  await page.getByRole("checkbox", { name: "Print the gluing guide as well" }).check();
  await expect(page.locator(".paper-count")).toContainText("of the guide");
  await expect(page.getByRole("img", { name: "Page 1 of the gluing guide" })).toBeVisible();
  const pages = await sheets(page).count();
  expect(pages).toBeGreaterThan(1);

  // The print window suggests the title of the page as the name of the file.
  const titles = await page.evaluate(() =>
    ["beforeprint", "afterprint"].map((name) => {
      dispatchEvent(new Event(name));
      return document.title;
    }),
  );
  expect(titles).toEqual(["Globe", "Workshop · PaperWorld"]);
  // The way to the printer: real sheets, one to a page, nothing else.
  const paper = await PDFDocument.load(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
  mkdirSync("e2e/.shots", { recursive: true });
  writeFileSync("e2e/.shots/printed.pdf", await paper.save());
  expect(paper.getPageCount()).toBe(pages);
  for (const sheet of paper.getPages()) {
    expect(sheet.getWidth()).toBeCloseTo(210 * mm, -1);
    expect(sheet.getHeight()).toBeCloseTo(297 * mm, -1);
  }
  const saved = await PDFDocument.load(await bytesOf(await saveAs(page, "Download PDF")));
  expect(saved.getPageCount()).toBe(pages);
});

test("open a model of one's own", async ({ page }) => {
  const problems = watch(page);
  await open(page);
  const field = page.locator('input[type="file"]');
  await field.setInputFiles({ name: "wobble.stl", mimeType: "model/stl", buffer: wavyBall(80, true) });
  await expect(page.getByText("Opened wobble.stl")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Reduced from 25,280 to \d+ triangles/)).toBeVisible();
  await expect(nameField(page)).toHaveAttribute("placeholder", "wobble");
  await page.waitForTimeout(600);
  await shoot(page, "workshop-own-file");
  const faces = page.locator(".slide-output");
  const before = await faces.innerText();
  await page.getByRole("slider", { name: "Detail" }).fill("40");
  await expect(faces).not.toHaveText(before);
  await page.getByRole("button", { name: "Tip sideways" }).click();

  // What comes out can go in again.
  const obj = await bytesOf(await saveAs(page, "Download OBJ"));
  expect(obj.toString("utf8")).toMatch(/^v -?[\d.]+/m);
  const stl = await bytesOf(await saveAs(page, "Download STL"));
  expect(stl.length).toBe(84 + 50 * stl.readUInt32LE(80));
  await field.setInputFiles({ name: "again.obj", mimeType: "model/obj", buffer: obj });
  await expect(page.getByText("Opened again.obj")).toBeVisible();

  // It is too large for a link, and the button says so.
  await page.getByRole("button", { name: "Copy link" }).press("Enter");
  await expect(page.getByText("A model from a file is too large for a link.")).toBeVisible();

  // A broken file leaves the last model where it is.
  await field.setInputFiles({ name: "broken.obj", mimeType: "model/obj", buffer: Buffer.from("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 9\n") });
  await expect(page.getByText("broken.obj could not be opened")).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose another file" })).toBeVisible();
  await expect(nameField(page)).toHaveAttribute("placeholder", "again");
  await shoot(page, "workshop-broken-file");
  await field.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("milk") });
  await expect(page.getByText("notes.txt is not a file this app can open.")).toBeVisible();

  // The draft keeps the file's model too.
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(nameField(page)).toHaveAttribute("placeholder", "again");
  expect(problems).toEqual([]);
});

test("a thin plate may stand, but not lie", async ({ page }) => {
  const problems = watch(page);
  await page.setViewportSize(sizes.phone);
  await open(page);
  // As long as the names of files from the internet are.
  const name = "Thin_plate_for_the_shelf_in_the_hallway_version_12_low_poly_final";
  const field = page.locator('input[type="file"]');
  const corners = [[0, 0, 0], [200, 0, 0], [200, 200, 0], [0, 200, 0], [0, 0, 2], [200, 0, 2], [200, 200, 2], [0, 200, 2]].map((corner) => `v ${corner.join(" ")}\n`).join("");
  await field.setInputFiles({ name: `${name}.obj`, mimeType: "model/obj", buffer: Buffer.from(`${corners}f 4 3 2 1\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n`) });
  await expect(page.getByText(`Opened ${name}.obj`)).toBeVisible();
  await settingsFree(page);
  await page.getByRole("button", { name: "Tip forwards" }).click();
  await expect(page.getByText(`${name} cannot be laid on this side`)).toBeVisible();
  await expect(nameField(page)).toHaveAttribute("placeholder", name);
  await page.getByRole("button", { name: "Tip sideways" }).click();
  await laidOut(page);
  await field.setInputFiles({ name: "broken.obj", mimeType: "model/obj", buffer: Buffer.from(`${corners}f 1 2 9\n`) });
  await expect(page.getByRole("button", { name: "Choose another file" })).toBeVisible();
  await settingsFree(page);
  expect(await overflow(page)).toEqual([]);
  await shoot(page, "phone-messages");
  await page.setViewportSize(laptop);
  await settingsFree(page);
  await shoot(page, "workshop-laptop-messages");
  for (const size of [laptop, { width: 1280, height: 720 }, narrow]) {
    await page.setViewportSize(size);
    await toolsInView(page);
  }
  expect(problems).toEqual([]);
});

test("a strip that is only folded has nothing to glue", async ({ page }) => {
  const problems = watch(page);
  await open(page);
  const corners = [0, 1, 2, 3, 4].flatMap((x) => [0, 2].map((z) => `v ${x} ${(x % 2) * 0.6} ${z}\n`)).join("");
  const sides = [1, 3, 5, 7].map((at) => `f ${at} ${at + 1} ${at + 3} ${at + 2}\n`).join("");
  await page.locator('input[type="file"]').setInputFiles({ name: "strip.obj", mimeType: "model/obj", buffer: Buffer.from(corners + sides) });
  await expect(page.getByText("Opened strip.obj")).toBeVisible();
  await tab(page, "Paper").click();
  // Low enough for one sheet. Larger, its four sides lie on sheets of their own and are glued after all.
  await page.getByRole("spinbutton", { name: "Finished height" }).fill("30");
  await laidOut(page);
  await expect(count(page)).toHaveText("1 sheet of A4");
  await tab(page, "Gluing").click();
  await expect(page.locator(".step-words")).toHaveText("There is nothing to glue. Fold it along the dashed lines.");
  await expect(page.getByRole("checkbox", { name: "Print the gluing guide as well" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play all" })).toBeDisabled();
  await page.locator("body").press("Space");
  await expect(page.locator(".half-model .board svg path").first()).toBeAttached();
  await shoot(page, "workshop-strip");
  expect(problems).toEqual([]);
});

test("an edge without room for a tab is closed with tape", async ({ page }) => {
  const seeds = Array.from({ length: 80 }, (_, i) => i + 1);
  const design = seeds.map((seed): Design => ({ ...withShape(firstDesign, { kind: "gem", seed, detail: 8 }), height: 80 })).find((one) => build(one).net.seams.some((seam) => !seam.tab));
  if (!design) throw new Error("no gem has such an edge");
  const { steps, seams } = build(design).net;
  const bare = steps.flatMap(({ seam }, index) => (seams[seam].tab ? [] : [index]));
  await open(page, `/editor/?look=new#m=${toCode(design)}`);
  await expect(page).toHaveURL(/\/editor\/$/);
  await tab(page, "Gluing").click();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText(bare.length === 1 ? "1 edge has no room for a tab. Close it with tape." : `${bare.length} edges have no room for a tab. Close them with tape.`)).toBeVisible();
  await expect(panel.locator("[data-tape]")).toHaveCount(bare.length);
  await page.getByRole("button", { name: `Step ${bare[0] + 1}`, exact: true }).click();
  await expect(page.locator(".step-words")).toContainText(`tape the two edges with the number ${bare[0] + 1} together.`);
  await page.waitForTimeout(600);
  await shoot(page, "workshop-tape");
  await page.getByRole("button", { name: "Tape this edge" }).click();
  await expect(page.locator(".step-words")).not.toContainText(`the number ${bare[0] + 1} `);

  // Without any tabs all of them are taped, and the line below the tabs says so.
  await page.getByRole("spinbutton", { name: "Glue tabs" }).fill("0");
  await expect(panel.getByText("Without tabs you close the edges with tape.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tape this edge" })).toBeVisible();
});

test("sheets to tape together say where they meet", async ({ page }) => {
  await open(page);
  await shape(page, "Cube").click();
  await tab(page, "Paper").click();
  await page.getByRole("spinbutton", { name: "Finished height" }).fill("160");
  await expect(page.getByText("160 mm wide and 160 mm deep when it is finished.")).toBeVisible();
  await laidOut(page);
  const hint = page.getByText("Where two sheets meet, both have a dotted line with the same letter.");
  // In parts, every one fits on its sheet.
  await expect(hint).toHaveCount(0);
  await page.getByRole("radio", { name: "Tape sheets together" }).check({ force: true });
  await expect(hint).toBeVisible();
  await laidOut(page);
  const texts = await sheets(page).evaluateAll((all) => all.map((sheet) => [...sheet.querySelectorAll("text")].map((text) => text.textContent ?? "")));
  const letters = texts.flat().filter((text) => /^[A-Z]$/.test(text));
  expect(letters.length).toBeGreaterThan(2);
  for (const letter of new Set(letters)) {
    // Each line is on two sheets, and the later one says where it goes.
    const on = texts.flatMap((sheet, index) => (sheet.includes(letter) ? [index + 1] : []));
    expect(on, letter).toHaveLength(2);
    expect(texts[on[1] - 1]).toContain(`Cut along the dotted line and lay it on line ${letter} of sheet ${on[0]}.`);
  }
  await page.waitForTimeout(400);
  await shoot(page, "workshop-taped");
});

test("a link carries the whole model", async ({ page, browser }) => {
  await open(page);
  await shape(page, "Star").click();
  await page.getByRole("slider", { name: "Points" }).fill("7");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Copied a link to Star")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  // Whoever gets it may still have the classic design, which cannot read it.
  expect(link).toContain("/editor/?look=new#m=");
  const design = fromCode(link.split("#m=")[1] ?? "") as Design;
  expect(design.shape).toEqual({ kind: "shape", id: "star", sides: 7 });

  // Somebody else opens it.
  const elsewhere = await browser.newContext({ locale: "en-US" });
  const other = await elsewhere.newPage();
  await other.goto(link);
  await expect(nameField(other)).toHaveAttribute("placeholder", "Star");
  await expect(other.getByRole("slider", { name: "Points" })).toHaveValue("7");
  expect(other.url()).toMatch(/\/editor\/$/);
  // What lay there before is one step back.
  await other.getByRole("button", { name: "Undo" }).click();
  await expect(nameField(other)).toHaveAttribute("placeholder", "Globe");

  await other.goto("/editor/#m=broken");
  await expect(other.getByText("This link does not contain a complete model.")).toBeVisible();
  // Links from before the day the app got two designs say nothing about a design.
  await other.goto(link.replace("?look=new", ""));
  await expect(nameField(other)).toHaveAttribute("placeholder", "Star");
  // The router may put the address of the page back before the page hears of the next link.
  await other.evaluate((code) => {
    location.hash = `#m=${code}`;
    history.replaceState(history.state, "", location.pathname);
  }, toCode(withShape(firstDesign, { kind: "shape", id: "heart" })));
  await expect(nameField(other)).toHaveAttribute("placeholder", "Heart");
  await elsewhere.close();

  // On top of other work, the way back leads to exactly that work, whatever was done since.
  await shape(page, "Cube").click();
  await page.goto(link);
  await expect(nameField(page)).toHaveAttribute("placeholder", "Star");
  await shape(page, "Heart").click();
  await page.getByRole("button", { name: "Back to Cube" }).click();
  await expect(nameField(page)).toHaveAttribute("placeholder", "Cube");
});

test("a file opens where no worker starts", async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, "Worker"));
  await open(page);
  await page.locator('input[type="file"]').setInputFiles({ name: "wobble.stl", mimeType: "model/stl", buffer: wavyBall(40, true) });
  await expect(page.getByText("Opened wobble.stl")).toBeVisible({ timeout: 30_000 });
  await laidOut(page);
  expect(await sheets(page).count()).toBeGreaterThan(0);
});

test.describe("on a later visit", () => {
  test.use({ serviceWorkers: "allow" });
  test("a file opens without a connection", async ({ page, context }) => {
    await open(page);
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    await context.setOffline(true);
    await open(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "wobble.stl", mimeType: "model/stl", buffer: wavyBall(40, true) });
    await expect(page.getByText("Opened wobble.stl")).toBeVisible({ timeout: 30_000 });
    await laidOut(page);
    // The sheets come from a worker. One that had not come up would be gone by now.
    expect(page.workers()).toHaveLength(1);
  });
});

test("is awake soon after it loads, on a slow phone too", async ({ browser }) => {
  const context = await browser.newContext({ viewport: sizes.phone, hasTouch: true, isMobile: true, locale: "en-US" });
  const lines: string[] = [];
  for (const [address, control] of [["/", "#pull"], ["/editor/", "[role=tab]"]]) {
    const page = await context.newPage();
    await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      const long: number[] = [];
      Object.assign(window, { long });
      new PerformanceObserver((list) => long.push(...list.getEntries().map(({ duration }) => Math.round(duration)))).observe({ type: "longtask", buffered: true });
    });
    await page.goto(address, { waitUntil: "commit" });
    // React leaves its mark on an element when it starts to listen to it.
    const awake = await page.evaluate(async (selector) => {
      while (!Object.keys(document.querySelector(selector) ?? {}).some((key) => key.startsWith("__reactProps"))) await new Promise((done) => setTimeout(done, 5));
      return Math.round(performance.now());
    }, control);
    await page.waitForTimeout(4500);
    const { paint, long } = await page.evaluate(() => ({ paint: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0), long: (window as unknown as { long: number[] }).long }));
    lines.push(`${address} first paint ${paint} ms, awake ${awake} ms, tasks over 50 ms: ${long.join(" ")}`);
    expect(awake).toBeLessThan(6000);
    await page.close();
  }
  mkdirSync("e2e/.shots", { recursive: true });
  writeFileSync("e2e/.shots/speed.txt", lines.join("\n"));
  await context.close();
});

test("quick hands do no harm", async ({ page }) => {
  const problems = watch(page);
  await open(page);
  for (const name of ["Whale", "House", "Fir tree", "Cube", "Heart", "Pencil", "Rock"]) await shape(page, name).click();
  const roll = page.getByRole("button", { name: "Roll another" });
  for (let i = 0; i < 6; i += 1) await roll.click();
  const number = page.getByRole("spinbutton", { name: "Number" });
  await number.fill("999999");
  await number.press("Enter");
  await expect(number).toHaveValue("9999");
  await tab(page, "Paper").click();
  const height = page.getByRole("spinbutton", { name: "Finished height" });
  await height.fill("100000");
  await height.press("Tab");
  await expect(height).toHaveValue("300");
  await expect(count(page)).toContainText(/^\d+ sheets/);
  await page.getByRole("button", { name: "As tall as one sheet allows" }).click();
  await expect(count(page)).toHaveText("1 sheet of A4");
  for (let i = 0; i < 20; i += 1) await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator(".model-name input")).toHaveAttribute("placeholder", "Globe");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect(count(page)).toHaveText("1 sheet of A4");
  expect(problems).toEqual([]);
});

test("pull it apart, turn it and take a picture", async ({ page }) => {
  await open(page);
  const slider = page.getByRole("slider", { name: "Pull apart" });
  await page.locator("body").press("Space");
  await expect(slider).toHaveValue("100");
  await shoot(page, "workshop-flat");
  await page.locator("body").press("Space");
  await expect(slider).toHaveValue("0");
  const board = table(page);
  const picture = board.locator("svg");
  const before = await atRest(picture);
  await board.focus();
  await page.keyboard.press("ArrowRight");
  expect(await picture.innerHTML()).not.toBe(before);
  await page.keyboard.press("0");
  await expect.poll(() => picture.innerHTML()).toBe(before);
  await page.keyboard.press("+");
  await expect.poll(() => picture.innerHTML()).not.toBe(before);
  await page.getByRole("button", { name: "Reset camera" }).click();
  await expect.poll(() => picture.innerHTML()).toBe(before);
  await page.keyboard.press("?");
  const list = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(list).toContainText("Turn the model");
  await page.waitForTimeout(400);
  await shoot(page, "workshop-shortcuts");
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await page.getByRole("button", { name: "Separate faces" }).click();
  await expect(page.getByRole("button", { name: "Reassemble" })).toBeVisible();
  await page.waitForTimeout(500);
  await shoot(page, "workshop-apart");

  const png = await bytesOf(await saveAs(page, "Download picture without background"));
  expect([...png.subarray(0, 4)]).toEqual([137, 80, 78, 71]);
  expect(Math.max(png.readUInt32BE(16), png.readUInt32BE(20))).toBe(2400);
  mkdirSync("e2e/.shots", { recursive: true });
  writeFileSync("e2e/.shots/picture-cutout.png", png);
  await page.getByRole("button", { name: "Save as" }).click();
  await shoot(page, "workshop-save");
});

test("the whole journey on a phone", async ({ browser }) => {
  const context = await browser.newContext({ viewport: sizes.phone, hasTouch: true, isMobile: true, acceptDownloads: true, locale: "en-US" });
  const page = await context.newPage();
  const problems = watch(page);
  await open(page);
  await shoot(page, "phone-workshop");
  await shape(page, "House").tap();
  await tab(page, "Paper").tap();
  await page.getByRole("spinbutton", { name: "Finished height" }).fill("120");
  await shoot(page, "phone-paper");
  await laidOut(page);
  await page.getByRole("radio", { name: "Sheets", exact: true }).tap();
  await expect(sheets(page).first()).toBeVisible();
  await shoot(page, "phone-sheets");
  const model = build({ ...firstDesign, shape: { kind: "shape", id: "house" }, pattern: { kind: "plain", size: 8, colour: null }, height: 120 });
  const { id, poly } = model.net.faces[1];
  const [index] = pagesWith(model, { face: id, side: 0, a: poly[0], b: poly[1] });
  const { sheet, position } = await onSheet(page, model, id, centreOf(poly), index);
  await sheet.tap({ position });
  await expect(tab(page, "Colour")).toHaveAttribute("aria-selected", "true");
  await page.getByRole("textbox", { name: "Face label" }).fill("Home");
  await shoot(page, "phone-face");
  await tab(page, "Colour").tap();
  await expect(page.getByRole("textbox", { name: "Face label" })).toBeHidden();
  await page.getByRole("radio", { name: "Model", exact: true }).tap();
  await tab(page, "Gluing").tap();
  await page.getByRole("button", { name: "Glue this edge" }).tap();
  await expect(page.locator(".step-words")).toContainText("the number 2.");
  await page.waitForTimeout(500);
  await shoot(page, "phone-gluing");
  expect(await overflow(page)).toEqual([]);
  await expect(page.getByRole("button", { name: "Print", exact: true })).toBeInViewport();
  const pdf = await PDFDocument.load(await bytesOf(await saveAs(page, "Download PDF")));
  expect(pdf.getPageCount()).toBe(model.layout.pages.length);
  await page.waitForTimeout(900);
  await page.reload();
  await expect(nameField(page)).toHaveAttribute("placeholder", "House");
  expect(problems).toEqual([]);
  await context.close();
});

/** Drawings that point at an outline, and how many of those outlines the page does not hold. */
const outlines = (page: Page) =>
  page.evaluate(() => {
    const drawn = [...document.querySelectorAll("use")];
    return { drawn: drawn.length, missing: drawn.filter((use) => !document.querySelector(use.getAttribute("href") ?? "")).length };
  });

test("on arrival the model lies down in its sheet and gets up again", async ({ page }) => {
  await page.goto("/");
  const slider = page.getByRole("slider", { name: "Pull the model apart" });
  for (const value of ["100", "10"]) await expect.poll(() => slider.inputValue(), { intervals: [100], timeout: 15_000 }).toBe(value);
});

test("the table on the home page works by keyboard and hands its model over", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/");
  await settle(page);
  const { drawn, missing } = await outlines(page);
  expect(drawn).toBeGreaterThan(80);
  expect(missing).toBe(0);
  const slider = page.getByRole("slider", { name: "Pull the model apart" });
  await slider.focus();
  await page.keyboard.press("End");
  await expect(slider).toHaveValue("100");
  await shoot(page, "home-flat");
  await page.keyboard.press("Home");
  await expect(slider).toHaveValue("0");
  await page.keyboard.press("ArrowUp");
  await expect(slider).not.toHaveValue("0");
  const models = page.getByRole("list", { name: "Pick another model" });
  await models.getByRole("button", { name: "Star" }).press("Enter");
  await models.getByRole("button", { name: "Globe" }).press("Enter");
  expect((await outlines(page)).missing).toBe(0);
  expect(problems).toEqual([]);
  await models.getByRole("button", { name: "Whale" }).press("Enter");
  await page.getByRole("link", { name: "Open this model in the workshop" }).first().press("Enter");
  await expect(nameField(page)).toHaveAttribute("placeholder", "Whale");

  await page.goto("/");
  await page.getByRole("spinbutton", { name: "Number of the rock" }).fill("1234");
  await page.getByRole("link", { name: "Open number 1234 in the workshop" }).click();
  await expect(nameField(page)).toHaveAttribute("placeholder", "Rock 1234");

  // A file from the shelf travels along. Nobody can choose one before the page is awake.
  await page.goto("/");
  await settle(page);
  await page.locator('input[type="file"]').setInputFiles({ name: "bump.obj", mimeType: "model/obj", buffer: wavyBall(8, false) });
  await expect(page.getByText("Opened bump.obj")).toBeVisible();
});

test("the home page stays in place while a model grows to many sheets", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await page.getByRole("list", { name: "Pick another model" }).getByRole("button", { name: "Whale" }).press("Enter");
  const section = page.locator(".size");
  for (const size of [sizes.desktop, laptop, sizes.phone]) {
    await page.setViewportSize(size);
    const tall = new Set<number>();
    for (const height of [30, 90, 200, 300]) {
      await section.getByRole("spinbutton", { name: "Finished height" }).fill(String(height));
      const many = build({ ...withShape(firstDesign, { kind: "shape", id: "whale" }), height }).layout.pages.length;
      await expect(section.locator(".size-count strong")).toHaveText(`${many} ${many === 1 ? "sheet" : "sheets"} of A4`);
      // Every sheet is there, whole and large enough to see what lies on it.
      const shown = await section.locator(".size-sheets").evaluate((box) => {
        const room = box.getBoundingClientRect();
        return [...box.children].filter((sheet) => {
          const { left, top, right, bottom, width } = sheet.getBoundingClientRect();
          return width > 24 && left >= room.left - 1 && right <= room.right + 1 && top >= room.top - 1 && bottom <= room.bottom + 1;
        }).length;
      });
      expect(shown, `${size.width} px, ${height} mm`).toBe(many);
      tall.add(Math.round((await section.boundingBox())?.height ?? 0));
      if (height > 90) await section.screenshot({ path: `e2e/.shots/home-size-${size.width}-${height}.jpg`, type: "jpeg", quality: 80 });
    }
    expect([...tall], `${size.width} px`).toHaveLength(1);
  }
  // Paper and pattern of the shelf belong together.
  await page.setViewportSize({ width: 1280, height: 800 });
  const [paper, pattern] = await Promise.all(["Paper", "Pattern"].map((name) => page.locator(".shelf-looks").getByRole("group", { name, exact: true }).boundingBox()));
  expect(paper?.y).toBe(pattern?.y);
});

test("the header keeps its order, and the menu of a phone leads to the classic design", async ({ page }) => {
  for (const size of [sizes.phone, sizes.tablet, sizes.desktop]) {
    await page.setViewportSize(size);
    await page.goto("/");
    await settle(page);
    const left = await page.evaluate(() =>
      [".brand", ".top-pages", ".ld-design", ".ld-lang:not(.ld-design)", ".theme-button", ".menu-button", ".k-loadout"].flatMap((part) => {
        const box = document.querySelector(`.top ${part}`)?.getBoundingClientRect();
        return box?.width ? [Math.round(box.left)] : [];
      }),
    );
    // On a phone the pages and the other design are in the menu. On a wide screen there is no menu.
    expect(left).toHaveLength(size === sizes.desktop ? 6 : 5);
    expect(left).toEqual([...left].sort((a, b) => a - b));
  }
  await page.setViewportSize(sizes.phone);
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Classic design" })).toHaveAttribute("href", "?look=classic");
  await page.waitForTimeout(300);
  await shoot(page, "phone-menu");

  // On a wide screen it makes way for the header. How wide depends on how long the words are.
  const sheet = page.locator("dialog.menu-sheet");
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect(sheet).toBeHidden();
  await expect(page.locator(".top-pages")).toBeVisible();
  await page.goto("/?lang=ru");
  await settle(page);
  await page.locator(".menu-button").click();
  await expect(sheet).toBeVisible();
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(sheet).toBeHidden();
  await expect(page.locator(".top-pages")).toBeVisible();
});

test("a title of one long word stays in one line on a small phone", async ({ page }) => {
  for (const [lang, route] of [["fr", "/guide/"], ["fr", "/privacy/"], ["ru", "/privacy/"], ["uk", "/privacy/"], ["nl", "/faq/"]]) {
    await page.goto(`${route}?lang=${lang}`);
    await page.waitForFunction((code) => document.documentElement.lang === code, lang);
    await settle(page);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const torn = await page.locator("h1").evaluate((title) => {
        const text = title.firstChild as Text;
        return [...text.data.matchAll(/\S+/g)].flatMap((word) => {
          const range = document.createRange();
          range.setStart(text, word.index);
          range.setEnd(text, word.index + word[0].length);
          return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1 ? word[0] : [];
        });
      });
      expect(torn, `${lang} ${route} at ${width} px`).toEqual([]);
    }
  }
});

test("numbers are written as the language does", async ({ page }) => {
  await page.goto("/editor/?lang=de");
  await page.waitForFunction(() => document.documentElement.lang === "de");
  await settle(page);
  await page.getByRole("tab").nth(2).click();
  await page.getByRole("tabpanel").getByRole("spinbutton").first().fill("90.5");
  await expect(page.locator(".half-model").getByText("90,5 mm")).toBeVisible();
});

test("work from two tabs is kept, and cleared work is gone", async ({ page, context }) => {
  await open(page);
  const second = await context.newPage();
  await open(second);
  // What changes in the first second is taken for the work of the app itself.
  await second.waitForTimeout(1200);
  await shape(page, "Cube").click();
  await expect(page.getByText("Kept in this browser")).toBeVisible();
  await shape(second, "Heart").click();
  await expect(second.getByText("Kept in this browser")).toBeVisible();
  await second.close();
  await page.reload();
  await expect(nameField(page)).toHaveAttribute("placeholder", "Heart");
  await page.getByRole("button", { name: "Show the other one" }).click();
  await expect(nameField(page)).toHaveAttribute("placeholder", "Cube");

  await page.goto("/privacy/");
  await page.getByRole("button", { name: "Clear saved work" }).click();
  await expect(page.getByText("This browser no longer keeps a model.")).toBeVisible();
  await page.goto("/editor/");
  await settle(page);
  await expect(nameField(page)).toHaveAttribute("placeholder", "Globe");
  await expect(page.getByRole("button", { name: "Show the other one" })).toHaveCount(0);
});

test("says so where nothing can be kept", async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException("refused", "SecurityError");
    };
  });
  await page.setViewportSize(sizes.phone);
  await open(page);
  await expect(page.getByText("This browser does not keep your work. Save it as a file.")).toBeVisible();
  expect(await overflow(page)).toEqual([]);
  await shoot(page, "phone-refused");
  await page.setViewportSize(laptop);
  await nameField(page).fill("The longest name that fits into this field, for a paper model");
  await toolsInView(page);
  await shoot(page, "workshop-laptop-refused");
  await page.goto("/privacy/");
  await page.getByRole("button", { name: "Clear saved work" }).click();
  await expect(page.getByText("This browser does not let the page reach its storage.")).toBeVisible();
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "bump.obj", mimeType: "model/obj", buffer: wavyBall(8, false) });
  await expect(page.getByText("bump.obj could not be passed on")).toBeVisible();
});

/** A language in which every text of the app is two fifths longer. */
function longWords(): Record<string, string> {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name) && !/^kit|\.test\./.test(name));
  const texts = files.flatMap((name) => [...readFileSync(`src/${name}`, "utf8").matchAll(/"((?:[^"\\\n]|\\.)+)"|>([^<>{}]*[a-z][^<>{}]*)</g)].map(([, quoted, shown]) => (quoted ?? shown).replace(/\s+/g, " ").trim()));
  return Object.fromEntries(texts.map((text) => [text, text.replace(/\{[^}]*\}|[aeiou]/gi, (part) => (part.length > 1 ? part : part + part))]));
}
/** Buttons, links and labels whose words stick out of them. */
const squeezed = (page: Page) =>
  page.evaluate(() => {
    const found = new Set<string>();
    for (const box of document.querySelectorAll<HTMLElement>("main :is(button, a, label)")) {
      const room = box.getBoundingClientRect();
      const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        // Words for screen readers only have no room on purpose.
        if (!room.width || (text.parentElement?.clientWidth ?? 9) === 1) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        const words = range.getBoundingClientRect();
        if (words.width && (words.left < room.left - 2 || words.right > room.right + 2 || words.top < room.top - 2 || words.bottom > room.bottom + 2)) found.add(text.nodeValue?.trim() ?? "");
      }
    }
    return [...found];
  });

test("words two fifths longer still fit", async ({ page }) => {
  test.slow();
  const words = longWords();
  await page.route("**/locales/de.json*", (route) => route.fulfill({ json: words }));
  for (const [name, size, address] of [
    ["home", sizes.desktop, "/"],
    ["home-laptop", laptop, "/"],
    ["home-phone", sizes.phone, "/"],
    ["workshop", { width: 1280, height: 720 }, "/editor/"],
    ["workshop-laptop", laptop, "/editor/"],
    ["workshop-phone", sizes.phone, "/editor/"],
    ["guide-phone", sizes.phone, "/guide/"],
    ["faq", laptop, "/faq/"],
  ] as const) {
    await page.setViewportSize(size);
    await page.goto(`${address}?lang=de`);
    await settle(page, 700);
    const cards = address === "/editor/" ? ["", "colour", "paper", "gluing"] : [""];
    for (const [index, card] of cards.entries()) {
      if (card) await page.getByRole("tab").nth(index).click();
      await page.waitForTimeout(300);
      expect(await overflow(page), name + card).toEqual([]);
      expect(await squeezed(page), name + card).toEqual([]);
      await shoot(page, `long-${name}${card && `-${card}`}`, address === "/" && name === "home");
    }
  }
});

// Pictures for people to look at: other sizes, dark, German and Arabic. Nothing may stick out at the side.
for (const [name, size, address, scheme] of [
  ["workshop-dark-gluing", sizes.desktop, "/editor/", "dark"],
  ["workshop-tablet-colour", sizes.tablet, "/editor/", "light"],
  ["workshop-german", sizes.desktop, "/editor/?lang=de", "light"],
  ["workshop-arabic", sizes.desktop, "/editor/?lang=ar", "light"],
  ["workshop-arabic-paper", { width: 1280, height: 720 }, "/editor/?lang=ar", "light"],
  ["workshop-arabic-phone", sizes.phone, "/editor/?lang=ar", "dark"],
  ["workshop-laptop-gluing", laptop, "/editor/", "light"],
  ["workshop-upright", upright, "/editor/", "dark"],
  ["workshop-narrow", narrow, "/editor/", "light"],
  ["workshop-wide", wide, "/editor/", "light"],
  ["home-wide-whole", wide, "/", "light"],
  ["guide-wide-whole", wide, "/guide/", "light"],
  ["faq-wide", wide, "/faq/", "light"],
  ["home-laptop", laptop, "/", "light"],
  ["home-upright", upright, "/", "light"],
  ["home-narrow", narrow, "/", "light"],
  ["home-german", sizes.desktop, "/?lang=de", "light"],
  ["home-arabic", sizes.desktop, "/?lang=ar", "light"],
  ["lost", sizes.desktop, "/nowhere/", "light"],
  ["lost-phone", sizes.phone, "/nowhere/", "dark"],
] as const) {
  test(`looks right: ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(address);
    await settle(page, 700);
    const tabs = page.getByRole("tab");
    if (name.includes("gluing")) await tabs.nth(3).click();
    if (name.includes("colour")) await tabs.nth(1).click();
    if (name.includes("paper")) await tabs.nth(2).click();
    await page.waitForTimeout(500);
    expect(await overflow(page)).toEqual([]);
    await shoot(page, name, name.endsWith("whole"));
  });
}

test("names the models at the edge of the table in the language of the page", async ({ page }) => {
  await page.goto("/?lang=de");
  await page.waitForFunction(() => document.documentElement.lang === "de");
  const models = page.locator(".models button");
  await expect(models.filter({ hasText: "Stern" })).toHaveCount(1);
  await expect(models.filter({ hasText: "Tanne" })).toHaveCount(1);
  await expect(page.locator(".shelf li").filter({ hasText: "Dodekaeder" })).toHaveCount(1);
  await expect(page.locator(".models")).not.toContainText("Fir tree");
  await expect(page.locator(".shelf")).not.toContainText("Dodecahedron");
});

test("the menu for saving stays inside a low window", async ({ page }) => {
  for (const [width, height] of [
    [568, 320],
    [360, 480],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/editor/");
    await settle(page, 700);
    const opener = page.getByRole("button", { name: "Save as" });
    for (const block of ["center", "end"] as const) {
      await opener.evaluate((button, place) => button.scrollIntoView({ block: place, behavior: "instant" }), block);
      await opener.click();
      const choices = page.getByRole("group", { name: "Save as" }).getByRole("button");
      await expect(choices.first()).toBeVisible();
      for (const choice of await choices.all()) {
        await choice.scrollIntoViewIfNeeded();
        await expect(choice).toBeInViewport({ ratio: 0.9 });
      }
      await page.keyboard.press("Escape");
    }
  }
});
