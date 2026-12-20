import { keys, totals, quantity } from "./nutrition.mjs";

// A local wall-clock value preserves the meal's calendar day even after travel.
export function localTime(now = new Date()) {
  const part = (n) => String(n).padStart(2, "0");
  return (
    now.getFullYear() +
    "-" +
    part(now.getMonth() + 1) +
    "-" +
    part(now.getDate()) +
    "T" +
    part(now.getHours()) +
    ":" +
    part(now.getMinutes())
  );
}
export function shiftDay(day, offset) {
  const date = new Date(day + "T12:00");
  date.setDate(date.getDate() + offset);
  return localTime(date).slice(0, 10);
}

export function eaten(food, weights, share) {
  if (food.kind !== "plate") return weights.map(quantity);
  if (![0.5, 1].includes(share)) throw Error("Check the portion eaten.");
  return weights.map((n) => quantity(n) * share);
}

export function rescale(weights, target) {
  const grams = weights.map(quantity);
  const sum = grams.reduce((a, b) => a + b, 0);
  const goal = quantity(target);
  if (!(sum > 0) || !(goal > 0)) throw Error("Enter the food weight in grams.");
  return grams.map((n) => (n * goal) / sum);
}
export function portionTotals(food, weights, share) {
  const values = totals(food, eaten(food, weights, share));
  if (keys.some((key) => values[key] != null && !Number.isFinite(values[key])))
    throw Error("Check the amounts and nutrient values.");
  return values;
}

export function dayTotals(entries) {
  const values = {};
  const partial = [];
  for (const key of keys) {
    const known = entries.map((e) => e.values[key]).filter(Number.isFinite);
    values[key] = known.length ? known.reduce((a, b) => a + b, 0) : null;
    if (known.length && known.length < entries.length) partial.push(key);
  }
  return { values, partial };
}

// One transaction per change. Only announce success after IndexedDB commits.
function transact(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("plate-scan-diary", 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore("meals", { keyPath: "id" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("meals", mode);
        const request = action(tx.objectStore("meals"));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (err) {
        reject(err);
      } finally {
        db.close();
      }
    };
  });
}
export async function listMeals() {
  const rows = await transact("readonly", (s) => s.getAll());
  return rows.sort(
    (a, b) => b.when.localeCompare(a.when) || b.created - a.created,
  );
}
export const saveMeal = (entry) => transact("readwrite", (s) => s.put(entry));
export const removeMeal = (id) => transact("readwrite", (s) => s.delete(id));
