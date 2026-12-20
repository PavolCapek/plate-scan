import { test } from "node:test";
import assert from "node:assert/strict";
import {
  encryptBackup,
  decryptBackup,
  passwordKey,
  validate,
} from "../docs/backup.mjs";
import { retention, Drive } from "../docs/drive.mjs";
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

test("retain 30 daily copies per device including today's verified replacement", () => {
  const files = Array.from({ length: 35 }, (_, i) => ({
    device: "A",
    day: String(35 - i),
  }));
  const other = { device: "B", day: "35" };
  const pending = {
    device: "A",
    day: "35",
    pending: true,
    createdTime: new Date().toISOString(),
  };
  const extra = { ...files[1] };
  const all = [other, pending, files[0], files[1], extra, ...files.slice(2)];
  assert.deepEqual(retention(all, "A", "35"), [
    files[0],
    extra,
    ...files.slice(30),
  ]);
  assert.deepEqual(retention(files, "A", "36"), files.slice(29));
});

test("failed read-back cannot promote a Drive file or remove the prior backup", async () => {
  const drive = new Drive("test", 100);
  const actions = [];
  drive.request = async (_, options) => {
    actions.push(options.method);
    return new Response('{"id":"test","size":1}', {
      headers: {
        Location:
          "https://www.googleapis.com/upload/drive/v3/files?upload_id=test",
      },
    });
  };
  drive.download = async () => new Uint8Array([0]);
  await assert.rejects(
    drive.upload(new Uint8Array([1]), "A", [
      { device: "A", pending: true, createdTime: "2025-01-01" },
    ]),
    /verification failed/,
  );
  assert.deepEqual(actions, ["POST", "PUT"]);
});

test("Drive picker follows pagination and ignores unrelated files", async () => {
  const drive = new Drive("test", 100);
  let page = 0;
  drive.request = async (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get("spaces"), "appDataFolder");
    assert.equal(params.get("pageToken"), page ? "page2" : null);
    return Response.json(
      page++
        ? {
            files: [
              {
                name:
                  "platescan-" + crypto.randomUUID() + "-2026-05-01.platescan",
              },
            ],
          }
        : { files: [{ name: "unknown" }], nextPageToken: "page2" },
    );
  };
  assert.equal((await drive.list()).length, 1);
  assert.equal(page, 2);
});
