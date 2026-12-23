// What goes from one design to the other. Runs with both designs behind the real web server.
// The classic design stores the language and light or dark, and nothing else. Its model lives as long as its page.
import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { type Design, firstDesign, fromCode, toCode, withShape } from "../src/engine/design";
import { button, cookie, home, listen, open, press, shows, stored } from "./both/steps";

/** Everything in localStorage, also the names that both designs share. */
const kept = (page: Page): Promise<Record<string, string>> => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
const shoot = (page: Page, name: string) => page.screenshot({ path: `../.shots/classic-${name}.jpg`, type: "jpeg", quality: 82 });

/** The workshop of the new design is there, with its model and its sheets. */
const stands = (page: Page) => expect(page.locator(".paper-count")).toHaveAttribute("aria-busy", "false", { timeout: 30_000 });
const nameField = (page: Page): Locator => page.getByRole("textbox", { name: "Name of the model" });
const height = (page: Page): Locator => page.getByRole("spinbutton", { name: "Finished height" });
/** The model of the new design by its name, its height and its shape, as people see them. */
async function holds(page: Page, { name, tall, shape }: { name: string; tall: number; shape: string }): Promise<void> {
  await stands(page);
  await expect(nameField(page)).toHaveValue(name);
  await expect(page.getByRole("tabpanel").getByRole("button", { name: shape, exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Paper" }).click();
  await expect(height(page)).toHaveValue(String(tall));
}

const whale: Design = { ...withShape(firstDesign, { kind: "shape", id: "whale" }), height: 140, title: "Moby" };
const moby = { name: "Moby", tall: 140, shape: "Whale" };

test("the classic design has stored nothing of a model, and the new one finds its own again", async ({ page, context }) => {
  test.setTimeout(150_000);
  const faults = listen(page);
  const html = page.locator("html");
  const language = page.locator("header .ld-lang:not(.ld-design) select");
  await open(page, "/editor/", "classic");
  // A whole model, with every kind of setting there is.
  await page.getByRole("button", { name: "Dodecahedron" }).click();
  await page.getByRole("slider", { name: /^Finished height/ }).fill("100");
  await page.getByRole("slider", { name: /^Glue tabs/ }).fill("8");
  await page.getByRole("button", { name: "Rotate palette" }).click();
  await page.getByRole("textbox", { name: "Face label" }).fill("Top");
  await expect(page.locator(".stage-label")).toHaveText("Dodecahedron · 12 faces");
  await page.getByRole("button", { name: "Toggle theme" }).click();
  const dark = await html.evaluate((element) => element.classList.contains("dark"));
  await language.selectOption("fr");
  await expect(html).toHaveAttribute("lang", "fr");
  await language.selectOption("en");
  await expect(html).toHaveAttribute("lang", "en");
  await page.waitForTimeout(1200);
  const left = { "loadout.language": "en", theme: dark ? "dark" : "light" };
  expect(await kept(page)).toEqual(left);
  expect(await stored(page)).toEqual({});
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);
  await shoot(page, "1-made");

  // A model of its own in the new design. It stays there while the design changes in the same tab.
  await open(page, "/editor/", "new");
  await stands(page);
  expect(await html.evaluate((element) => element.classList.contains("dark"))).toBe(dark);
  await page.getByRole("tabpanel").getByRole("button", { name: moby.shape, exact: true }).click();
  await nameField(page).fill(moby.name);
  await page.getByRole("tab", { name: "Paper" }).click();
  await height(page).fill(String(moby.tall));
  await expect(page.locator(".kept")).toHaveText("Kept in this browser");
  await shoot(page, "2-new");
  await press(page, "new");
  await expect(page.locator(".stage-label")).toHaveText("Crystal · 15 faces");
  expect(await kept(page)).toMatchObject(left);

  // Whoever has begun to work in the classic design gets the other one beside it, and loses nothing.
  await page.getByRole("button", { name: "Pyramid" }).click();
  await page.getByRole("textbox", { name: "Face label" }).fill("Sand");
  const [beside] = await Promise.all([context.waitForEvent("page"), button(page, "classic").filter({ visible: true }).first().click()]);
  const more = listen(beside);
  await shows(beside, "new");
  await holds(beside, moby);
  await shows(page, "classic");
  await expect(page.locator(".stage-label")).toHaveText(/^Pyramid/);
  await expect(page.getByRole("textbox", { name: "Face label" })).toHaveValue("Sand");
  expect([...faults, ...more]).toEqual([]);
});

test("a copied link opens its model for people who have never changed the design", async ({ page, context, browser }) => {
  test.setTimeout(150_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "/editor/", "new");
  await stands(page);
  await page.getByRole("tabpanel").getByRole("button", { name: moby.shape, exact: true }).click();
  await nameField(page).fill(moby.name);
  await page.getByRole("tab", { name: "Paper" }).click();
  await height(page).fill(String(moby.tall));
  await stands(page);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("#m=");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link.startsWith(`${home}/editor/?look=new#m=`)).toBe(true);
  expect(fromCode(link.split("#m=")[1])).toMatchObject({ height: moby.tall, title: moby.name });

  // Somebody else, in a browser of their own that shows the classic design.
  const theirs = await browser.newContext({ baseURL: home, ignoreHTTPSErrors: true, locale: "en-US" });
  const other = await theirs.newPage();
  const faults = listen(other);
  await other.goto("/");
  await shows(other, "classic");
  await other.goto(link);
  await shows(other, "new");
  await holds(other, moby);
  await expect(other).toHaveURL(`${home}/editor/`);
  // For this visit only: nobody has asked for the design to stay.
  expect(await cookie(theirs)).toMatchObject([{ value: "new-visit", expires: -1 }]);
  expect(faults).toEqual([]);
  await theirs.close();
});

test("a link from the days when the new design stood here alone still opens its model", async ({ page, context }) => {
  test.setTimeout(150_000);
  const faults = listen(page);
  const old = `/editor/#m=${toCode(whale)}`;
  await page.goto("/");
  await shows(page, "classic");
  await page.goto(old);
  await shows(page, "new");
  await holds(page, moby);
  await expect(page).toHaveURL(`${home}/editor/`);
  expect(await cookie(context)).toMatchObject([{ value: "new-visit", expires: -1 }]);
  // Whoever asks for the classic design gets it, model or not.
  await page.goto(old.replace("#", "?look=classic#"));
  await shows(page, "classic");
  await expect(page).toHaveURL(`${home}/editor/`);
  expect(await cookie(context)).toEqual([]);
  expect(faults).toEqual([]);
});

test("the way from the home page to the workshop leaves a chosen design as it is", async ({ page, context }) => {
  const faults = listen(page);
  const years = async () => (await cookie(context)).filter(({ value, expires }) => value === "new" && expires > Date.now() / 1000 + 360 * 86_400);
  await page.goto("/");
  await press(page, "classic");
  expect(await years()).toHaveLength(1);
  await page.getByRole("list", { name: "Pick another model" }).getByRole("button", { name: moby.shape }).press("Enter");
  await page.getByRole("link", { name: "Open this model in the workshop" }).first().click();
  await expect(page).toHaveURL(`${home}/editor/`);
  await stands(page);
  await expect(page.getByRole("tabpanel").getByRole("button", { name: moby.shape, exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await years()).toHaveLength(1);
  await press(page, "new");
  expect(await cookie(context)).toEqual([]);
  expect(faults).toEqual([]);
});

test("an own model stands upright in the classic design, and is no mirror image of itself", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/editor/", "classic");
  // One corner of a box, 1 to the right, 2 up and 3 towards us. Its first face is the back, the only one with edges of 1 and 2.
  const corner = "v 0 0 0\nv 1 0 0\nv 0 2 0\nv 0 0 3\nf 1 2 3\nf 1 2 4\nf 1 3 4\nf 2 3 4\n";
  await page.locator('input[type="file"][accept=".obj"]').setInputFiles({ name: "corner.obj", mimeType: "text/plain", buffer: Buffer.from(corner) });
  await expect(page.locator(".stage-label")).toHaveText(/4 faces/);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "SVG", exact: true }).click()]);
  const svg = readFileSync(await file.path(), "utf8");
  type Dot = [x: number, y: number];
  const faces = [...svg.matchAll(/<polygon points="([^"]+)"/g)].map(([, points]) => points.split(" ").map((point) => point.split(",").map(Number) as Dot)).filter((face) => face.length === 3);
  const turns = faces.flatMap((face) =>
    face.flatMap((o, i) => {
      const [a, b] = [face[(i + 1) % 3], face[(i + 2) % 3]].map(([x, y]): Dot => [x - o[0], y - o[1]]).sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
      const [short, long, square] = [Math.hypot(...a), Math.hypot(...b), Math.abs(a[0] * b[0] + a[1] * b[1])];
      return square < 0.01 && Math.abs(long / short - 2) < 0.001 ? [Math.sign(b[0] * a[1] - b[1] * a[0])] : [];
    }),
  );
  // Seen from behind with the top up, what was on the right is on the left. The printed side is the outside.
  expect(turns).toEqual([-1]);
  expect(faults).toEqual([]);
});
