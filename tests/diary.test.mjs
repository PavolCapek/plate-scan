import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { version } from "../docs/updates.mjs";
import {
  dayTotals,
  mealSummary,
  foodKey,
  libraryFood,
  eaten,
  shiftDay,
  localTime,
  portionTotals,
  rescale,
} from "../docs/diary.mjs";
import { parseScan } from "../docs/nutrition.mjs";

const meal = parseScan(
  JSON.stringify({
    kind: "plate",
    scan: "345678",
    items: [
      { name: "Chicken", g: 180, kcal: 297, protein: 56 },
      { name: "Rice", g: 200, kcal: 260, protein: 5.4, fibre: 0.8 },
      { name: "Veg", g: 100, kcal: 45, protein: 2, fibre: 3 },
    ],
  }),
  "345678",
);

test("ate all uses the supplied full meal exactly once, even after correcting weights", () => {
  const weights = meal.items.map((item) => item.g);
  assert.equal(portionTotals(meal, weights, 1).kcal, 602);
  assert.equal(portionTotals(meal, weights, 0.5).kcal, 301);
  const corrected = rescale(weights, "240,0");
  assert.deepEqual(corrected, [90, 100, 50]);
  assert.equal(portionTotals(meal, corrected, 1).kcal, 301);
  assert.equal(portionTotals(meal, corrected, 0.5).kcal, 150.5);
  assert.deepEqual(eaten(meal, corrected, 1), corrected);
  assert.deepEqual(weights, [180, 200, 100]);
  assert.throws(() => rescale([0, 0], 150));
  assert.throws(() => rescale(weights, ""));
});
test("setting an incorrect item to zero removes its nutrients and missing values", () => {
  const v = portionTotals(meal, [0, 200, 100], 1);
  assert.equal(v.kcal, 305);
  assert.equal(v.fibre, 3.8);
  assert.throws(() => portionTotals(meal, [0, 0, 0], 1));
  assert.throws(() => portionTotals(meal, [1, -1, 1], 1));
});
test("local dates preserve day at midnight, year boundary and DST", () => {
  assert.equal(localTime(new Date(2026, 0, 1, 0, 5)), "2026-01-01T00:05");
  assert.equal(shiftDay("2026-01-01", -1), "2025-12-31");
  assert.equal(shiftDay("2026-03-29", 1), "2026-03-30");
  assert.equal(shiftDay("2026-10-25", 1), "2026-10-26");
});
test("daily totals sum unrounded values, retain zero and flag partial coverage", () => {
  const { values, partial } = dayTotals([
    { values: { kcal: 100.4, fat: 0, fibre: 1 } },
    { values: { kcal: 100.4, fat: 0, fibre: null } },
  ]);
  assert.equal(values.kcal, 200.8);
  assert.equal(values.fibre, 1);
  assert.equal(values.fat, 0);
  assert.equal(values.sugar, null);
  assert.deepEqual(partial, ["fibre"]);
});
test("partial nutrients survive a legacy half plate, a day and a week without rewriting the meal", () => {
  const weights = [180, 100, 0];
  const values = portionTotals(meal, weights, 0.5);
  const entry = { food: meal, weights, share: 0.5, values };
  assert.equal(values.fibre, null);
  assert.equal(mealSummary(entry).values.fibre, 0.2);
  assert.deepEqual(dayTotals([entry]).partial, ["fibre"]);
  const week = dayTotals([entry, { values: { kcal: 200, protein: 10, fibre: 2 } }]);
  assert.equal(week.values.fibre, 2.2);
  assert.deepEqual(week.partial, ["fibre"]);
  assert.equal(week.values.sugar, null);
  assert.equal(entry.values.fibre, null);
  const recorded = { ...entry, values: { ...values, fibre: 4 } };
  assert.equal(mealSummary(recorded).values.fibre, 4);
  assert.deepEqual(mealSummary(recorded).partial, []);
});
test("worker and displayed versions match", () => {
  assert.ok(
    readFileSync(new URL("../docs/sw.js", import.meta.url), "utf8")
      .replaceAll("'", '"')
      .includes('const release = "' + version + '"'),
  );
});

test("saving a corrected half plate scales a new portion only once", () => {
  const saved = libraryFood({ food: meal, weights: [90, 100, 50], share: 0.5 });
  assert.equal(saved.basis, 120);
  assert.equal(saved.values.kcal, 150.5);
  assert.equal(saved.values.fibre, null);
  assert.equal(portionTotals(saved, [240], 1).kcal, 301);
  assert.equal(portionTotals(saved, [60], 1).protein, 7.925);
});
test("a library label preserves its reference amounts, pack and usual portion", () => {
  const food = {
    kind: "label",
    name: "Vanilla  Whey",
    basis: 100,
    unit: "g",
    pack: 500,
    values: { kcal: 390, protein: 80, sugar: 0 },
  };
  const saved = libraryFood({ food, weights: ["30,5"] });
  assert.equal(saved.basis, 100);
  assert.equal(saved.usual, 30.5);
  assert.equal(saved.pack, 500);
  food.values.protein = 0;
  assert.equal(portionTotals(saved, [30], 1).protein, 24);
  assert.equal(portionTotals(saved, [30], 1).sugar, 0);
  assert.equal(foodKey(saved.name), foodKey("  vanilla whey "));
});
test("manual foods support servings and scoops with missing nutrients", () => {
  const food = {
    kind: "manual",
    name: "Whey",
    basis: 1,
    values: { protein: 24 },
  };
  assert.equal(libraryFood({ food }).unit, "serving");
  const saved = libraryFood({ food: { ...food, unit: "scoop" } });
  assert.equal(portionTotals(saved, ["1,5"], 1).protein, 36);
  assert.equal(portionTotals(saved, ["1,5"], 1).kcal, null);
  for (const bad of [
    { basis: 0 },
    { name: "  " },
    { values: {} },
    { values: { protein: NaN } },
  ])
    assert.throws(() => libraryFood({ food: { ...food, ...bad } }));
});
