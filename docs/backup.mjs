import { foodKey } from "./diary.mjs";
import { keys } from "./nutrition.mjs";
import { recommendations } from "./targets.mjs";

const encode = new TextEncoder();
const header = encode.encode("PlateScan:1\n");
const correctionHeader = encode.encode("PlateScan:corrections:1\n");
export const maxBytes = 32 * 1024 * 1024;

function check(condition) {
  if (!condition) throw Error("Incomplete or unsupported Plate Scan backup.");
}
function shape(row, fields) {
  check(row && typeof row === "object" && !Array.isArray(row));
  check(Object.keys(row).every((key) => fields.includes(key)));
}
const name = (value) => typeof value === "string" && value.trim().length > 0;
const positive = (value) => Number.isFinite(value) && value > 0;
function date(day) {
  check(
    /^\d{4}-\d\d-\d\d$/.test(day) &&
      Number.isFinite(Date.parse(day)) &&
      new Date(day).toISOString().slice(0, 10) === day,
  );
}
function nutrients(values) {
  shape(values, keys);
  check(
    keys.every(
      (k) =>
        (k === "freeSugar" && !Object.hasOwn(values, k)) ||
        values[k] === null ||
        values[k] === 0 ||
        positive(values[k]),
    ),
  );
}
function food(row) {
  check(name(row?.name));
  if (row.kind === "plate") {
    shape(row, ["kind", "name", "items"]);
    check(
      Array.isArray(row.items) &&
        row.items.length > 0 &&
        row.items.length <= 20,
    );
    for (const item of row.items) {
      shape(item, ["name", "g", "values", "unit"]);
      check(
        item.unit === undefined ||
          ["g", "ml", "serving", "bar", "scoop"].includes(item.unit),
      );
      check(name(item.name) && positive(item.g));
      nutrients(item.values);
    }
    return row.items.length;
  }
  shape(row, ["kind", "name", "unit", "basis", "usual", "pack", "values"]);
  check(
    ["manual", "label", "library"].includes(row.kind) && positive(row.basis),
  );
  check(
    (row.kind === "manual" && row.unit == null) ||
      ["g", "ml", "serving", "bar", "scoop"].includes(row.unit),
  );
  check(
    (row.pack == null || positive(row.pack)) &&
      (row.usual == null || positive(row.usual)),
  );
  nutrients(row.values);
  return 1;
}

// Reject unknown fields on export as well as import. Never include photos,
// browser state, credentials or automatically populated library rows.
export function validate(data) {
  shape(data, ["meals", "foods", "targets"]);
  const { meals, foods, targets } = data;
  check(Array.isArray(meals) && Array.isArray(foods));
  check(new Set(meals.map((m) => m?.id)).size === meals.length);
  check(new Set(foods.map((f) => f?.key)).size === foods.length);
  for (const meal of meals) {
    shape(meal, [
      "id",
      "created",
      "when",
      "food",
      "weights",
      "share",
      "values",
    ]);
    check(
      name(meal.id) &&
        Number.isFinite(meal.created) &&
        [0.5, 1].includes(meal.share),
    );
    check(
      typeof meal.when === "string" &&
        /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(meal.when),
    );
    date(meal.when.slice(0, 10));
    check(
      Array.isArray(meal.weights) &&
        meal.weights.length === food(meal.food) &&
        meal.weights.every((n) => n === 0 || positive(n)) &&
        meal.weights.some(positive),
    );
    nutrients(meal.values);
  }
  for (const row of foods) {
    shape(row, ["key", "food"]);
    food(row.food);
    check(row.food.kind === "library" && row.key === foodKey(row.food.name));
  }
  if (targets !== null) {
    shape(targets, ["profile", "baseline", "changes"]);
    shape(targets.profile, [
      "sex",
      "age",
      "height",
      "weight",
      "activity",
      "training",
      "goal",
      "pace",
    ]);
    // Older gain profiles may only fit the original calorie and macro ranges.
    try {
      recommendations(targets.profile);
    } catch (error) {
      if (
        targets.profile.training !== "strength" ||
        targets.profile.goal !== "gain"
      )
        throw error;
      recommendations(targets.profile, { legacy: true });
    }
    const fields = keys.filter((k) => k !== "sugar" && k !== "freeSugar");
    function amounts(row) {
      shape(row, fields);
      check(fields.every((k) => positive(row[k])));
    }
    amounts(targets.baseline);
    check(
      targets.changes &&
        typeof targets.changes === "object" &&
        !Array.isArray(targets.changes) &&
        Object.keys(targets.changes).length,
    );
    for (const [day, values] of Object.entries(targets.changes)) {
      date(day);
      amounts(values);
    }
  }
  check(meals.length || foods.length || targets);
}

export function passwordKey(password) {
  if (password.trim().length < 12)
    throw Error("Use at least 12 characters for the backup password.");
  return crypto.subtle.importKey(
    "raw",
    encode.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
}

function derive(key, salt) {
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

// Version 1 stores a fixed header, 16-byte salt, 12-byte IV and authenticated ciphertext.
export async function encryptBackup(data, key) {
  if (!data.meals.length && !data.foods.length && !data.targets)
    throw Error("There’s nothing to back up yet.");
  validate(data);
  return seal(data, key, header);
}

export const encryptCorrections = (data, key) =>
  seal(data, key, correctionHeader);
export const decryptCorrections = async (bytes, key) =>
  (await openPayload(bytes, key, correctionHeader)).data;

async function seal(data, key, header) {
  const bytes = encode.encode(JSON.stringify({ created: Date.now(), data }));
  const start = header.length + 28;
  if (bytes.length + start + 16 > maxBytes)
    throw Error("Backup exceeds the 32 MB limit.");
  const output = new Uint8Array(start + bytes.length + 16);
  output.set(header);
  const salt = crypto.getRandomValues(
    output.subarray(header.length, start - 12),
  );
  const iv = crypto.getRandomValues(output.subarray(start - 12, start));
  const payload = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: header },
    await derive(key, salt),
    bytes,
  );
  output.set(new Uint8Array(payload), start);
  return output;
}

async function openPayload(bytes, key, header) {
  const start = header.length + 28;
  check(
    bytes.length > start + 16 &&
      bytes.length <= maxBytes &&
      header.every((b, i) => bytes[i] === b),
  );
  const salt = bytes.subarray(header.length, start - 12);
  const iv = bytes.subarray(start - 12, start);
  const aes = await derive(key, salt);
  let result;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: header },
      aes,
      bytes.subarray(start),
    );
    result = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw Error("Wrong password or damaged backup. Your diary is unchanged.");
  }
  check(
    Number.isFinite(result?.created) &&
      Number.isFinite(new Date(result.created).getTime()),
  );
  return result;
}

export async function decryptBackup(bytes, key) {
  const result = await openPayload(bytes, key, header);
  validate(result.data);
  return result;
}
