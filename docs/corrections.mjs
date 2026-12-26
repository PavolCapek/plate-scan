import { validate, decryptCorrections } from "./backup.mjs";
import {
  portionTotals,
  snapshot,
  applyCorrections,
  lastCorrection,
} from "./diary.mjs";
import { keys } from "./nutrition.mjs";

// Reserve a separate retention series per installation. Normal device IDs are UUIDv4.
export function correctionSeries(device) {
  if (device?.[14] !== "4") throw Error("Unknown backup device.");
  return device.slice(0, 14) + "a" + device.slice(15);
}
export const isCorrection = (file) => file.device?.[14] === "a";

function sorted(key, value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((k) => [k, value[k]]),
  );
}
const same = (a, b) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted);

function structure(meal) {
  const { values, food, ...entry } = meal;
  const { values: nutrients, items, ...base } = food;
  return [entry, base, items?.map(({ values, ...item }) => item)];
}

function checkPair(before, after) {
  if (!same(structure(before), structure(after)))
    throw Error("Only meal nutrients may change.");
  const totals = portionTotals(after.food, after.weights, after.share);
  for (const k of keys) {
    const n = after.values[k];
    if (
      totals[k] == null
        ? n != null
        : n == null || Math.abs(n - totals[k]) > 1e-6
    )
      throw Error("Meal totals disagree with the recorded portions.");
  }
  for (const { values } of after.food.items ?? [after.food])
    if (values.sugar != null && values.freeSugar > values.sugar)
      throw Error("Free sugar exceeds total sugar.");
}

// A saved food can only receive missing values. Never alter a recorded
// label value, serving size, name or other library metadata.
function checkFood(before, after) {
  const filled = structuredClone(before);
  const values = filled.food.values;
  for (const k of keys) {
    if (values[k] == null && Number.isFinite(after.food.values[k]))
      values[k] = after.food.values[k];
  }
  if (
    !same(filled, after) ||
    (values.sugar != null && values.freeSugar > values.sugar)
  )
    throw Error("Only fill missing library nutrients.");
}

function differences(original, revised, key, check) {
  if (original.length !== revised.length) throw Error("Keep all entries.");
  const index = new Map(revised.map((row) => [row[key], row]));
  const changes = [];
  for (const before of original) {
    const after = index.get(before[key]);
    if (!after) throw Error("Missing entry.");
    if (same(before, after)) continue;
    check(before, after);
    changes.push({ before, after });
  }
  return changes;
}

export function prepareCorrections(device, original, revised) {
  validate(original);
  validate(revised);
  if (!same(original.targets, revised.targets))
    throw Error("Keep the original profile.");
  const changes = differences(original.meals, revised.meals, "id", checkPair);
  const foodChanges = differences(
    original.foods,
    revised.foods,
    "key",
    checkFood,
  );
  if (!changes.length && !foodChanges.length)
    throw Error("No changed nutrients.");
  return { device, changes, foodChanges };
}

function matching(pairs, rows, store, key, check) {
  if (!Array.isArray(pairs)) throw Error("Invalid correction list.");
  if (!pairs.length) return [];
  for (const side of ["before", "after"])
    validate({
      meals: [],
      foods: [],
      targets: null,
      [store]: pairs.map((pair) => pair[side]),
    });
  const index = new Map(rows.map((row) => [row[key], row]));
  const updates = [];
  for (const { before, after } of pairs) {
    check(before, after);
    if (same(index.get(before[key]), before)) updates.push(after);
  }
  return updates;
}

export function matchingMeals(device, patch, meals) {
  if (patch.device !== device) throw Error("Wrong correction series.");
  return matching(patch.changes, meals, "meals", "id", checkPair);
}

export function matchingFoods(device, patch, foods) {
  if (patch.device !== device) throw Error("Wrong correction series.");
  return matching(patch.foodChanges ?? [], foods, "foods", "key", checkFood);
}

export async function syncCorrections(session, device, key, safe) {
  const series = correctionSeries(device);
  const last = await lastCorrection(device);
  const files = (await session.list())
    .filter(
      (f) =>
        f.device === series &&
        !f.pending &&
        (f.createdTime > (last?.created ?? 0) ||
          (f.createdTime === last?.created && last.foodsApplied == null)),
    )
    .sort((a, b) => a.createdTime - b.createdTime);
  let latest;
  for (const file of files) {
    if (!safe()) break;
    const patch = await decryptCorrections(await session.download(file), key);
    const current = await snapshot();
    // Older clients may already have applied this package's meals.
    const resume = file.createdTime === last?.created;
    const updates = resume
      ? []
      : matchingMeals(device, patch, current.data.meals);
    const foods = matchingFoods(device, patch, current.data.foods);
    const receipt = {
      created: file.createdTime,
      applied: resume ? last.applied : updates.length,
      foodsApplied: foods.length,
      skipped:
        (resume ? last.skipped : patch.changes.length - updates.length) +
        (patch.foodChanges?.length ?? 0) -
        foods.length,
    };
    if (!safe()) break;
    await applyCorrections(device, receipt, current.revision, updates, foods);
    latest = receipt;
  }
  return latest;
}
