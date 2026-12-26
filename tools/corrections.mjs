// Mac-only operator tool. No network writes without an explicit publish command.
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";
import { Cloud } from "../docs/cloud.mjs";
import {
  passwordKey,
  decryptBackup,
  encryptBackup,
  encryptCorrections,
  decryptCorrections,
} from "../docs/backup.mjs";
import {
  prepareCorrections,
  matchingMeals,
  matchingFoods,
  correctionSeries,
  isCorrection,
} from "../docs/corrections.mjs";
import { portionTotals } from "../docs/diary.mjs";
import { keys } from "../docs/nutrition.mjs";

const [command, file, revised] = process.argv.slice(2);
if (!["pull", "inspect", "edit", "check", "publish"].includes(command) || !file)
  throw Error(
    "Use pull FILE, inspect FILE, edit FILE OUTPUT < changes.json, or check/publish FILE REVISED",
  );
const key = await passwordKey(
  execFileSync(
    "/usr/bin/security",
    [
      "find-generic-password",
      "-a",
      "PlateScan",
      "-s",
      "Plate Scan backup",
      "-w",
    ],
    { encoding: "utf8" },
  ).replace(/\n$/, ""),
);
const read = async (path) =>
  (await decryptBackup(new Uint8Array(readFileSync(path)), key)).data;
const save = (path, bytes) =>
  writeFileSync(path, bytes, { flag: "wx", mode: 0o600 });
const original = command === "pull" ? null : await read(file);
if (command === "inspect") {
  console.log(JSON.stringify(original.meals));
} else if (command === "edit") {
  const draft = structuredClone(original);
  for (const { id, foodKey, index = 0, values } of JSON.parse(
    readFileSync(0, "utf8"),
  )) {
    if (foodKey != null) {
      const row = draft.foods.find((f) => f.key === foodKey);
      if (!row || id != null) throw Error("Invalid saved food.");
      Object.assign(row.food.values, values);
      continue;
    }
    const meal = draft.meals.find((m) => m.id === id);
    const item = (meal.food.items ?? [meal.food])[index];
    for (const [k, v] of Object.entries(values)) {
      if (!keys.includes(k) || !(v === null || (Number.isFinite(v) && v >= 0)))
        throw Error("Invalid nutrient correction.");
      item.values[k] = v;
    }
    meal.values = portionTotals(meal.food, meal.weights, meal.share);
  }
  prepareCorrections("local", original, draft);
  save(revised, await encryptBackup(draft, key));
  await read(revised);
} else {
  const session = new Cloud(
    readFileSync(homedir() + "/.plate-scan/connection.txt", "utf8").trim(),
  );
  const baseFetch = globalThis.fetch;
  globalThis.fetch = (url, options) =>
    baseFetch(url, {
      ...options,
      headers: { ...options.headers, Origin: "https://pavolcapek.github.io" },
    });
  const files = await session.list();
  const backups = files.filter((f) => !isCorrection(f) && !f.pending);
  const source = backups.find(
    (f) => !process.env.PLATE_DEVICE || f.device === process.env.PLATE_DEVICE,
  );
  if (
    !source ||
    (!process.env.PLATE_DEVICE &&
      new Set(backups.map((f) => f.device)).size !== 1)
  )
    throw Error("Select the source series with PLATE_DEVICE.");
  const bytes = await session.download(source);
  const current = (await decryptBackup(bytes, key)).data;
  if (command === "pull") {
    save(file, bytes);
    console.log("Verified meals:", current.meals.length);
  } else {
    const patch = prepareCorrections(
      source.device,
      original,
      await read(revised),
    );
    const payload = await encryptCorrections(patch, key);
    const decoded = await decryptCorrections(payload, key);
    const matches = matchingMeals(source.device, decoded, current.meals);
    const foods = matchingFoods(source.device, decoded, current.foods);
    console.log(
      "Saved foods:",
      patch.foodChanges.length,
      "Matching:",
      foods.length,
    );
    console.log(
      "Changed:",
      patch.changes.length,
      "Matching latest backup:",
      matches.length,
    );
    if (command === "publish") {
      if (
        matches.length !== patch.changes.length ||
        foods.length !== patch.foodChanges.length
      )
        throw Error("Rebase on the latest backup.");
      const series = correctionSeries(source.device);
      const previous = files.find((f) => f.device === series);
      if (previous && previous.createdTime >= source.createdTime)
        throw Error(
          "Wait for a newer verified device backup before sending another correction.",
        );
      console.log(await session.upload(payload, series));
    }
  }
}
