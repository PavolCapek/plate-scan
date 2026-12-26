export const fields = {
  kcal: "Calories",
  protein: "Protein",
  carbs: "Carbs",
  fat: "Fat",
  fibre: "Fibre",
  sugar: "Total sugar",
  saturated: "Saturated fat",
  freeSugar: "Free sugar (est.)",
};
export const keys = Object.keys(fields);
export function quantity(value) {
  if (typeof value !== "string" && typeof value !== "number") return NaN;
  const raw = String(value).trim().replace(",", ".");
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(raw)) return NaN;
  const n = Number(raw);
  return n <= 100000 ? n : NaN;
}
function positive(value) {
  const n = quantity(value);
  if (!(n > 0)) throw Error("Check the weight or volume and try again.");
  return n;
}
function title(value, fallback) {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, 100)
    : fallback;
}
function nutrients(row) {
  const values = {};
  for (const key of keys) {
    const n = row[key] == null ? null : quantity(row[key]);
    if (Number.isNaN(n))
      throw Error("A nutrient value is unreadable. Please retry the scan.");
    values[key] = n;
  }
  if (values.kcal == null)
    throw Error("Calories are missing. Try sharing again.");
  return values;
}
export function parseScan(text, id) {
  if (!id) throw Error("Take or choose a photo first.");
  let data;
  try {
    if (text.length > 20000) throw Error();
    data = JSON.parse(
      text
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, ""),
    );
  } catch {
    throw Error(
      "That isn’t a scan result. Run Scan food and paste the full response.",
    );
  }
  if (String(data?.scan) !== id)
    throw Error(
      "That result doesn’t match this scan. Share it again and paste the new result.",
    );
  if (data.kind === "retry")
    throw Error(title(data.reason, "Try sharing again."));
  if (data.kind === "label" && ["g", "ml"].includes(data.unit)) {
    const basis = positive(data.basis);
    return {
      kind: "label",
      name: title(data.name, "Packaged food"),
      basis,
      unit: data.unit,
      pack: data.pack == null ? null : positive(data.pack),
      values: nutrients(data),
    };
  }
  if (
    data.kind === "plate" &&
    Array.isArray(data.items) &&
    data.items.length &&
    data.items.length <= 10
  ) {
    return {
      kind: "plate",
      name: title(data.name, "Plated meal"),
      items: data.items.map((row) => {
        if (!row) throw Error("An item is missing. Try another scan.");
        return {
          name: title(row.name, "Food"),
          g: positive(row.g),
          values: nutrients(row),
        };
      }),
    };
  }
  throw Error("Couldn’t read this scan. Share the meal again.");
}
// A subtotal can be useful on screen, but must never become a complete
// nutrient in a saved food, correction or backup.
export function nutrientSummary(rows) {
  const values = {};
  const partial = [];
  for (const key of keys) {
    let sum = 0;
    let known = 0;
    let incomplete = false;
    for (const row of rows) {
      const n = row.values[key];
      if (n == null) continue;
      sum += n * (row.ratio ?? 1);
      if (row.partial?.includes(key)) incomplete = true;
      known++;
    }
    if (!Number.isFinite(sum))
      throw Error("Check the amounts and nutrient values.");
    values[key] = known ? sum : null;
    if (known && (known < rows.length || incomplete)) partial.push(key);
  }
  return { values, partial };
}

export function portionSummary(food, amounts) {
  const rows = food.kind === "plate" ? food.items : [food];
  const portions = [];
  for (const [index, row] of rows.entries()) {
    if (food.kind === "plate" && quantity(amounts[index]) === 0) continue;
    const ratio = positive(amounts[index]) / (row.g ?? row.basis);
    portions.push({ values: row.values, ratio });
  }
  if (!portions.length) throw Error("Enter at least one portion.");
  return nutrientSummary(portions);
}

export function completeValues({ values, partial }) {
  const complete = { ...values };
  for (const key of partial) complete[key] = null;
  return complete;
}

export function totals(food, amounts) {
  return completeValues(portionSummary(food, amounts));
}
