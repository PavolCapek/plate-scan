export const fields = {
  kcal: "Calories",
  protein: "Protein",
  carbs: "Carbs",
  fat: "Fat",
  fibre: "Fibre",
  sugar: "Total sugar",
  freeSugar: "Free sugar (est.)",
  saturated: "Saturated fat",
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
  if (values.sugar != null && values.freeSugar > values.sugar)
    values.freeSugar = null;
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
export function totals(food, amounts) {
  const rows = food.kind === "plate" ? food.items : [food];
  let used = false;
  const result = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const [index, row] of rows.entries()) {
    if (food.kind === "plate" && quantity(amounts[index]) === 0) continue;
    used = true;
    const ratio = positive(amounts[index]) / (row.g ?? row.basis);
    for (const key of keys) {
      if (row.values[key] == null) result[key] = null;
      else if (result[key] !== null) result[key] += row.values[key] * ratio;
    }
  }
  if (!used) throw Error("Enter at least one portion.");
  return result;
}
