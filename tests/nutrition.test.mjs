import { test } from "node:test";
import assert from "node:assert/strict";
import { quantity, parseScan, totals } from "../docs/nutrition.mjs";

const scan = "574329";
const label = {
  scan,
  kind: "label",
  name: "Cheese",
  basis: 100,
  unit: "g",
  pack: 200,
  kcal: 356,
  protein: 25,
  carbs: "2,2",
  fibre: null,
};
const plate = {
  scan,
  kind: "plate",
  items: [
    { name: "Chicken", g: 180, kcal: 297, protein: 56 },
    { name: "Rice", g: 200, kcal: 260, protein: 5.4, fibre: 0.8 },
  ],
};
const parse = (data) => parseScan(JSON.stringify(data), scan);

test("one serving and per 100 g agree, with comma decimals", () => {
  const cheese = parseScan("```json\n" + JSON.stringify(label) + "\n```", scan);
  assert.equal(cheese.values.carbs, 2.2);
  assert.equal(totals(cheese, ["40,0"]).protein, 10);
  assert.equal(
    totals(parse({ ...label, basis: 20, protein: 5 }), [40]).protein,
    10,
  );
  assert.equal(totals(cheese, [cheese.pack / 2]).kcal, 356);
  assert.equal(totals(cheese, [50]).fibre, null);
  assert.equal(
    totals(parse({ ...label, unit: "ml", basis: 250 }), [125]).kcal,
    178,
  );
});
test("unreadable values stay distinct from zero", () => {
  assert.equal(totals(parse({ ...label, sugar: 0 }), [50]).sugar, 0);
  assert.equal(totals(parse(plate), [180, 200]).fibre, null);
});
test("whole plate and changes use original amounts", () => {
  const meal = parse(plate);
  assert.equal(totals(meal, [180, 200]).kcal, 557);
  assert.equal(totals(meal, [90, 100]).kcal, 278.5);
  assert.equal(totals(meal, [180, 100]).kcal, 427);
  assert.equal(meal.items[1].g, 200);
});
test("unrelated, stale and incomplete clipboard text cannot create a review", () => {
  assert.throws(() => parseScan("something else", scan));
  assert.throws(() => parse({ ...label, scan: "654321" }), /doesn’t match/);
  assert.throws(() => parseScan(JSON.stringify(label), null));
  assert.throws(
    () => parse({ scan, kind: "retry", reason: "Show label" }),
    /Show label/,
  );
  for (const row of [
    { basis: 0 },
    { unit: "oz" },
    { kcal: null },
    { protein: -2 },
    { kcal: "356 kJ" },
    { pack: -1 },
    { protein: [1] },
  ])
    assert.throws(() => parse({ ...label, ...row }));
  for (const items of [[], [{}], [null], Array(11).fill(plate.items[0])])
    assert.throws(() => parse({ ...plate, items }));
});
test("invalid input cannot scale a portion", () => {
  for (const n of [-1, 0, "10g", null, "", "2.3.4", true, 1e15, Infinity])
    assert.throws(() => totals(parse(label), [n]));
  assert.equal(quantity(" 2,5 "), 2.5);
});

test("free sugar scales separately and conflicting imports survive for review", () => {
  const values = (extra) =>
    totals(
      parseScan(JSON.stringify({ ...label, sugar: 8, ...extra }), scan),
      [50],
    );
  assert.equal(values({}).freeSugar, null);
  assert.equal(values({ freeSugar: 0 }).freeSugar, 0);
  assert.equal(values({ freeSugar: 6 }).freeSugar, 3);
  assert.equal(values({ freeSugar: 9 }).freeSugar, 4.5);
  assert.equal(values({ freeSugar: 6 }).sugar, 4);
});
