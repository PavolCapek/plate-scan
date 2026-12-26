import { validate, decryptCorrections } from "./backup.mjs";
import {
  portionTotals,
  snapshot,
  applyMeals,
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

export function prepareCorrections(device, original, revised) {
  validate(original);
  validate(revised);
  if (
    !same(original.foods, revised.foods) ||
    !same(original.targets, revised.targets) ||
    original.meals.length !== revised.meals.length
  )
    throw Error("Keep the original meals, library and profile.");
  const index = new Map(revised.meals.map((m) => [m.id, m]));
  const changes = [];
  for (const before of original.meals) {
    const after = index.get(before.id);
    if (!after) throw Error("Missing meal.");
    if (same(before, after)) continue;
    checkPair(before, after);
    changes.push({ before, after });
  }
  if (!changes.length) throw Error("No changed nutrients.");
  return { device, changes };
}

export function matchingMeals(device, patch, meals) {
  if (patch.device !== device || !Array.isArray(patch.changes))
    throw Error("Wrong correction series.");
  for (const side of ["before", "after"])
    validate({
      meals: patch.changes.map((pair) => pair[side]),
      foods: [],
      targets: null,
    });
  const index = new Map(meals.map((m) => [m.id, m]));
  const updates = [];
  for (const { before, after } of patch.changes) {
    checkPair(before, after);
    if (same(index.get(before.id), before)) updates.push(after);
  }
  return updates;
}

export async function syncCorrections(session, device, key, safe) {
  const series = correctionSeries(device);
  const last = await lastCorrection(device);
  const files = (await session.list())
    .filter(
      (f) =>
        f.device === series &&
        !f.pending &&
        f.createdTime > (last?.created ?? 0),
    )
    .sort((a, b) => a.createdTime - b.createdTime);
  let latest;
  for (const file of files) {
    if (!safe()) break;
    const patch = await decryptCorrections(await session.download(file), key);
    const current = await snapshot();
    const updates = matchingMeals(device, patch, current.data.meals);
    const receipt = {
      created: file.createdTime,
      applied: updates.length,
      skipped: patch.changes.length - updates.length,
    };
    if (!safe()) break;
    await applyMeals(device, receipt, current.revision, updates);
    latest = receipt;
  }
  return latest;
}
