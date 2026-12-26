import { test } from "node:test";
import assert from "node:assert/strict";
import {
  correctionSeries,
  isCorrection,
  prepareCorrections,
  matchingMeals,
} from "../docs/corrections.mjs";
import {
  passwordKey,
  encryptCorrections,
  decryptCorrections,
  decryptBackup,
} from "../docs/backup.mjs";
import { libraryFood } from "../docs/diary.mjs";

const device = crypto.randomUUID();
const values = {
  kcal: 100,
  protein: 7,
  carbs: 10,
  fat: 3,
  fibre: 1,
  sugar: 2,
  saturated: null,
};
const food = { kind: "manual", name: "Milk", basis: 1, values };
const meal = {
  id: "m",
  created: 1,
  when: "2026-01-01T10:00",
  food,
  weights: [1],
  share: 1,
  values,
};
const original = { meals: [meal], foods: [], targets: null };
const revised = structuredClone(original);
revised.meals[0].values.saturated = 1;

test("corrections are encrypted separately and apply only to the same unchanged meal", async () => {
  const patch = prepareCorrections(device, original, revised);
  const key = await passwordKey("test password only");
  const bytes = await encryptCorrections(patch, key);
  assert.ok(isCorrection({ device: correctionSeries(device) }));
  assert.equal(isCorrection({ device }), false);
  await assert.rejects(decryptBackup(bytes, key));
  const decoded = await decryptCorrections(bytes, key);
  assert.deepEqual(matchingMeals(device, decoded, [meal]), revised.meals);
  assert.deepEqual(matchingMeals(device, decoded, []), []);
  assert.deepEqual(matchingMeals(device, decoded, revised.meals), []);
  assert.deepEqual(
    matchingMeals(device, decoded, [{ ...meal, weights: [2] }]),
    [],
  );
  assert.throws(() => matchingMeals(crypto.randomUUID(), decoded, [meal]));
  bytes[bytes.length - 1] ^= 1;
  await assert.rejects(decryptCorrections(bytes, key));
});

test("reject non-nutrient edits, invented totals and removal", () => {
  for (const edit of [
    (m) => (m.food.name = "Changed"),
    (m) => (m.weights = [2]),
    (m) => (m.when = "2026-01-04T10:00"),
    (m) => (m.values = { ...m.values, protein: 99 }),
  ]) {
    const copy = structuredClone(revised);
    edit(copy.meals[0]);
    assert.throws(() => prepareCorrections(device, original, copy));
  }
  assert.throws(() =>
    prepareCorrections(device, original, { ...revised, meals: [] }),
  );
});

test("combined portions with different units save as a single serving", () => {
  const items = ["ml", "g"].map((unit) => ({
    name: "item",
    g: 100,
    unit,
    values,
  }));
  const saved = libraryFood({
    food: { kind: "plate", name: "Breakfast", items },
    weights: [100, 50],
    share: 1,
  });
  assert.equal(saved.unit, "serving");
  assert.equal(saved.basis, 1);
  assert.equal(saved.values.kcal, 150);
});
