import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import relay from "../worker/results.mjs";

const origin = "https://pavolcapek.github.io";
const read = "1".repeat(64),
  write = "2".repeat(64);
const hash = (key) => createHash("sha256").update(key).digest("hex");
const env = { READ_HASH: hash(read), WRITE_HASH: hash(write) };

async function send(path, key, body, from) {
  const request = new Request("https://example.test/" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      ...(from ? { Origin: from } : {}),
    },
    body: JSON.stringify(body),
  });
  return relay.fetch(request, env);
}

test("relay separates reader and writer, validates origin and rejects non-results", async () => {
  assert.equal((await send("take", write, {}, origin)).status, 401);
  assert.equal((await send("submit", read, {})).status, 401);
  assert.equal((await send("take", read, {})).status, 403);
  assert.equal((await send("submit", write, {}, origin)).status, 403);
  for (const result of [
    "bad",
    "x".repeat(20001),
    '{"scan":"123456","kind":"photo"}',
  ])
    assert.equal((await send("submit", write, { result })).status, 400);
});

test("relay enforces five-minute expiry even between scheduled cleanups", async () => {
  const before = Date.now();
  const calls = [];
  env.DB = {
    async batch(statements) {
      assert.equal(statements.length, 2);
    },
    prepare(sql) {
      return {
        bind(...args) {
          calls.push({ sql, args });
          return { first: async () => null, run: async () => {} };
        },
      };
    },
  };
  const scan = "123456";
  const result = JSON.stringify({ scan, kind: "plate" });
  assert.equal((await send("submit", write, { result })).status, 204);
  const response = await send("take", read, { scan, started: before }, origin);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("cache-control"), "no-store");
  await relay.scheduled({}, env);
  assert.equal(calls[1].args[2], result);
  assert.match(calls[2].sql, /DELETE .*created>\?.*RETURNING payload/);
  assert.match(calls[3].sql, /DELETE .*created<=\?/);
  for (const cutoff of [calls[2].args[1], calls[3].args[0]])
    assert.ok(cutoff >= before - 300000 && cutoff <= Date.now() - 300000);
});
