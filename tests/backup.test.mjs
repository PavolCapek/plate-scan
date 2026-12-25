import { test } from "node:test";
import assert from "node:assert/strict";
import {
  encryptBackup,
  decryptBackup,
  passwordKey,
  validate,
} from "../docs/backup.mjs";
import { Cloud } from "../docs/cloud.mjs";
import { recommendations } from "../docs/targets.mjs";
import { libraryFood } from "../docs/diary.mjs";

const values = {
  kcal: 340,
  protein: 24,
  carbs: 2,
  fat: 26,
  fibre: null,
  sugar: 0,
  saturated: 10,
};
const meal = {
  id: "test",
  when: "2026-03-15T12:09",
  created: 1,
  weights: [100, 0],
  share: 0.5,
  food: {
    kind: "plate",
    name: "Cheese plate",
    items: [
      { name: "Cheese", g: 50, values },
      { name: "Cheese", g: 50, values },
    ],
  },
  values,
};
const profile = {
  age: 35,
  sex: "male",
  height: 180,
  weight: 80,
  goal: "maintain",
  activity: "inactive",
  training: "none",
  pace: null,
};
const baseline = recommendations(profile).targets;
const data = {
  meals: [meal],
  foods: [{ key: "cheese plate", food: libraryFood(meal) }],
  targets: {
    profile,
    baseline,
    changes: {
      "2026-04-01": baseline,
      "2026-04-02": { ...baseline, kcal: 2000 },
    },
  },
};

test("versioned authenticated backups round trip without plaintext or reusable keys", async () => {
  const key = await passwordKey("test password only");
  assert.equal(key.extractable, false);
  const bytes = await encryptBackup(data, key);
  assert(!new TextDecoder().decode(bytes).includes("Cheese"));
  assert.notDeepEqual(bytes, await encryptBackup(data, key));
  assert.deepEqual((await decryptBackup(bytes, key)).data, data);
  await assert.rejects(
    decryptBackup(bytes, await passwordKey("wrong password for test")),
    /Wrong password/,
  );
  bytes[bytes.length - 1] ^= 1;
  await assert.rejects(decryptBackup(bytes, key), /damaged/);
  bytes[0] ^= 1;
  await assert.rejects(decryptBackup(bytes, key), /unsupported/);
  assert.throws(() => passwordKey("short"));
});

test("reject malformed, duplicate, implicit, extra and empty records", () => {
  for (const edit of [
    (d) => d.meals.push(meal),
    (d) => d.foods.push(d.foods[0]),
    (d) => (d.foods[0].auto = true),
    (d) => (d.meals[0].photo = "photo"),
    (d) => (d.meals[0].weights = []),
    (d) => (d.meals[0].values.fibre = -1),
    (d) => (d.meals[0].when = "2026-02-31T12:00"),
    (d) => (d.targets.profile.weight = "80"),
    (d) => (d.targets.profile.other = "unknown"),
    (d) => delete d.targets.baseline.protein,
    (d) => (d.targets.changes["bad"] = baseline),
    (d) => (d.targets.changes = {}),
  ]) {
    const copy = structuredClone(data);
    edit(copy);
    assert.throws(() => validate(copy));
  }
  assert.throws(() => validate({ meals: [], foods: [], targets: null }));
});

test("failed read-back cannot promote a Cloudflare file", async () => {
  const client = new Cloud("test");
  const actions = [];
  client.request = async (path, method) => {
    actions.push(method);
    return Response.json({ id: "test" });
  };
  client.download = async () => new Uint8Array([0]);
  await assert.rejects(
    client.upload(new Uint8Array([1]), "A"),
    /verification failed/,
  );
  assert.deepEqual(actions, ["POST", "PUT"]);
});

test("older strength gain snapshots remain readable when the new split cannot fit", () => {
  const saved = {
    ...profile,
    sex: "female",
    age: 80,
    height: 150,
    weight: 160,
    training: "strength",
    goal: "gain",
    pace: "gradual",
  };
  assert.throws(() => recommendations(saved), /split/);
  const old = recommendations(saved, { legacy: true }).targets;
  validate({
    meals: [],
    foods: [],
    targets: { profile: saved, baseline: old, changes: { "2026-04-01": old } },
  });
});

test("optional free sugar survives encrypted backup alongside older records", async () => {
  const copy = structuredClone(data);
  copy.foods[0].food.values.freeSugar = 0;
  copy.meals[0].values.freeSugar = null;
  const key = await passwordKey("test password only");
  const restored = await decryptBackup(await encryptBackup(copy, key), key);
  assert.deepEqual(restored.data, copy);
  copy.meals[0].values.freeSugar = -2;
  assert.throws(() => validate(copy));
});
