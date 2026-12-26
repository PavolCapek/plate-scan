import {
  keys,
  totals,
  quantity,
  nutrientSummary,
  portionSummary,
} from "./nutrition.mjs";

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
  return totals(food, eaten(food, weights, share));
}

export function mealSummary({ food, weights, share, values }) {
  // Keep recorded totals authoritative. Recover missing plate subtotals
  // from the original ingredients without rewriting historical records.
  if (food?.kind !== "plate" || keys.every((k) => values[k] != null))
    return { values, partial: [] };
  const plate = portionSummary(food, eaten(food, weights, share));
  for (const key of keys)
    if (values[key] != null) plate.values[key] = values[key];
  plate.partial = plate.partial.filter((key) => values[key] == null);
  return plate;
}

export function dayTotals(entries) {
  return nutrientSummary(entries.map(mealSummary));
}

export const foodKey = (name) => name.trim().replace(/\s+/g, " ").toLowerCase();

// A library food has a single reference amount. Preserve the printed label
// even when the user logged a smaller portion. Plates use the corrected mix.
export function libraryFood({ food, weights, share }) {
  const plate = food.kind === "plate";
  const name = food.name.trim();
  const mixed =
    plate && food.items.some((item) => item.unit && item.unit !== "g");
  const basis = mixed
    ? 1
    : plate
      ? eaten(food, weights, share).reduce((a, b) => a + b, 0)
      : quantity(food.basis);
  const unit = food.unit ?? (plate && !mixed ? "g" : "serving");
  const values = plate
    ? portionTotals(food, weights, share)
    : { ...food.values };
  if (
    !name ||
    !(quantity(basis) > 0) ||
    !["g", "ml", "serving", "bar", "scoop"].includes(unit)
  )
    throw Error("Enter a name and a positive reference amount.");
  if (
    !keys.some((k) => values[k] != null) ||
    keys.some(
      (k) =>
        values[k] != null && (!Number.isFinite(values[k]) || values[k] < 0),
    )
  )
    throw Error("Enter at least one nutrient and check the values.");
  return {
    kind: "library",
    name,
    basis,
    unit,
    values,
    pack: food.pack ?? null,
    usual: plate ? basis : quantity(weights?.[0]) || basis,
  };
}

export const diaryChanges = new EventTarget();

function transact(stores, mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("plate-scan-diary", 5);
    open.onupgradeneeded = ({ oldVersion }) => {
      const db = open.result;
      if (oldVersion < 5) db.createObjectStore("meta");
      if (oldVersion < 1) db.createObjectStore("meals", { keyPath: "id" });
      if (oldVersion < 2) db.createObjectStore("foods", { keyPath: "key" });
      if (oldVersion < 3) db.createObjectStore("targets");
      if (oldVersion === 2 || oldVersion === 3) {
        // Explicit saves and edits replace the whole row without the auto flag.
        // Leave those rows and the independent diary snapshots untouched.
        const foods = open.transaction.objectStore("foods").openCursor();
        foods.onsuccess = () => {
          const cursor = foods.result;
          if (!cursor) return;
          if (cursor.value.auto === true) cursor.delete();
          cursor.continue();
        };
      }
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const writing = mode === "readwrite" && !stores.includes("meta");
      let tx;
      try {
        tx = db.transaction(writing ? [...stores, "meta"] : stores, mode);
        const request = action(...stores.map((name) => tx.objectStore(name)));
        if (writing)
          tx.objectStore("meta").put(crypto.randomUUID(), "revision");
        tx.oncomplete = () => {
          if (writing) diaryChanges.dispatchEvent(new Event("change"));
          resolve(request.result);
        };
        tx.onabort = () =>
          reject(tx.error ?? Error("Diary changed. Preview the backup again."));
      } catch (err) {
        tx?.abort();
        reject(err);
      } finally {
        db.close();
      }
    };
  });
}
// Keep the first comparison for pre-setup dates even after a same-day edit.
export function withTargets(previous, profile, day, targets) {
  return {
    profile,
    baseline: previous?.baseline ?? targets,
    changes: { ...previous?.changes, [day]: targets },
  };
}

export const loadTargets = () =>
  transact(["targets"], "readonly", (store) => store.get("current"));

// Serialize profile edits from different tabs with the dated target updates.
export const saveTargets = (profile, targets, day = localTime().slice(0, 10)) =>
  transact(["targets"], "readwrite", (store) => {
    const read = store.get("current");
    read.onsuccess = () => {
      store.put(withTargets(read.result, profile, day, targets), "current");
    };
    return read;
  });

export async function listMeals() {
  const rows = await transact(["meals"], "readonly", (s) => s.getAll());
  return rows.sort(
    (a, b) => b.when.localeCompare(a.when) || b.created - a.created,
  );
}
export const saveMeal = (entry) =>
  transact(["meals"], "readwrite", (s) => s.put(entry));
export const removeMeal = (id) =>
  transact(["meals"], "readwrite", (s) => s.delete(id));
export const listFoods = () =>
  transact(["foods"], "readonly", (s) => s.getAll());
export const removeFood = (key) =>
  transact(["foods"], "readwrite", (s) => s.delete(key));
export const saveFood = (food, previousKey) =>
  transact(["foods"], "readwrite", (s) => {
    const key = foodKey(food.name);
    const row = { key, food };
    if (previousKey === key) return s.put(row);
    // A name collision aborts the whole rename, leaving the old food intact.
    if (previousKey) s.delete(previousKey);
    return s.add(row);
  });

const diaryStores = ["meals", "foods", "targets"];
export const revision = () =>
  transact(["meta"], "readonly", (meta) => meta.get("revision"));

// A single transaction sees all three stores at the same point in time.
export function snapshot() {
  return transact(
    [...diaryStores, "meta"],
    "readonly",
    (meals, foods, targets, meta) => {
      const rows = meals.getAll(),
        library = foods.getAll();
      const record = targets.get("current"),
        stamp = meta.get("revision");
      return {
        get result() {
          return {
            revision: stamp.result,
            data: {
              meals: rows.result,
              foods: library.result,
              targets: record.result ?? null,
            },
          };
        },
      };
    },
  );
}

// Never overwrite edits committed in another tab since the restore preview.
export function replaceDiary(data, expectedRevision) {
  return transact(diaryStores, "readwrite", (meals, foods, targets) => {
    const tx = meals.transaction;
    const stamp = tx.objectStore("meta").get("revision");
    stamp.onsuccess = () => {
      if (stamp.result !== expectedRevision) return tx.abort();
      meals.clear();
      foods.clear();
      targets.clear();
      for (const meal of data.meals) meals.add(meal);
      for (const food of data.foods) foods.add(food);
      if (data.targets) targets.add(data.targets, "current");
    };
    return stamp;
  });
}

// Connection and non-extractable CryptoKey are local only, outside snapshots.
export const loadCloud = () =>
  transact(["meta"], "readonly", (store) => store.get("cloud"));
export const saveCloud = (value) =>
  transact(["meta"], "readwrite", (store) =>
    value ? store.put(value, "cloud") : store.delete("cloud"),
  );

export const lastCorrection = (device) =>
  transact(["meta"], "readonly", (meta) => meta.get("correction:" + device));

// Commit the receipt with the matching rows. Never clear or repopulate the diary.
export async function applyCorrections(
  device,
  receipt,
  expected,
  updates,
  library,
) {
  await transact(
    ["meals", "foods", "meta"],
    "readwrite",
    (meals, foods, meta) => {
      const stamp = meta.get("revision");
      const connection = meta.get("cloud");
      const previous = meta.get("correction:" + device);
      previous.onsuccess = () => {
        if (
          stamp.result !== expected ||
          connection.result?.device !== device ||
          !connection.result.key ||
          previous.result?.created > receipt.created ||
          (previous.result?.created === receipt.created &&
            previous.result.foodsApplied != null)
        )
          return meals.transaction.abort();
        for (const meal of updates) meals.put(meal);
        for (const row of library) foods.put(row);
        if (updates.length || library.length)
          meta.put(crypto.randomUUID(), "revision");
        meta.put(receipt, "correction:" + device);
      };
      return previous;
    },
  );
  if (updates.length || library.length)
    diaryChanges.dispatchEvent(new Event("change"));
}
