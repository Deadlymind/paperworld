import { expect, it } from "vitest";
import { found, readPlans, writePlans } from "./plans";
import { shapes, solidFor } from "./solids";
import { plansFor, searchPlans } from "./unfold";

it("knows the best nets of every shape without searching", () => {
  const searched = Object.fromEntries(shapes.map(({ id }) => [id, writePlans(searchPlans(solidFor({ kind: "shape", id })).slice(0, 8))]));
  expect(found).toEqual(searched);
  expect(plansFor(solidFor({ kind: "shape", id: "star" }))).toEqual(readPlans(found.star));
  // A star with other points is another star.
  expect(plansFor(solidFor({ kind: "shape", id: "star", sides: 7 })).length).toBeGreaterThan(8);
});
