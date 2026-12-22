const origin = "https://pavolcapek.github.io";
const ttl = 300000;
const reply = (status) => new Response(null, { status });

function expired(db, now) {
  return db.prepare("DELETE FROM results WHERE created<=?").bind(now - ttl);
}

async function handle(request, env) {
  const path = new URL(request.url).pathname;
  const reading = path === "/take";
  if (!reading && path !== "/submit") return reply(404);
  const from = request.headers.get("Origin");
  if (reading ? from !== origin : from !== null) return reply(403);
  if (reading && request.method === "OPTIONS") return reply(204);
  if (request.method !== "POST") return reply(405);
  const auth = request.headers.get("Authorization") || "";
  if (!/^Bearer [a-f0-9]{64}$/.test(auth)) return reply(401);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(auth.slice(7)),
  );
  const hash = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== (reading ? env.READ_HASH : env.WRITE_HASH)) return reply(401);
  if (Number(request.headers.get("Content-Length")) > 100000) return reply(413);
  const now = Date.now();
  let payload, scan, started;
  try {
    const body = await request.json();
    if (reading) {
      ({ scan, started } = body);
      if (!Number.isSafeInteger(started)) return reply(400);
    } else {
      if (typeof body.result !== "string" || body.result.length > 20000)
        return reply(400);
      payload = body.result
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      const data = JSON.parse(payload);
      if (!["plate", "label", "retry"].includes(data.kind)) return reply(400);
      scan = String(data.scan);
    }
    if (typeof scan !== "string" || !/^[1-9]\d{5}$/.test(scan))
      return reply(400);
  } catch {
    return reply(400);
  }
  if (reading) {
    // Consume once, even if a resume event races another poll.
    const row = await env.DB.prepare(
      "DELETE FROM results WHERE scan=? AND created>? AND created>=? RETURNING payload",
    )
      .bind(scan, now - ttl, started)
      .first();
    return row
      ? new Response(row.payload, {
          headers: { "Content-Type": "application/json" },
        })
      : reply(204);
  }
  await env.DB.batch([
    expired(env.DB, now),
    env.DB.prepare(
      "INSERT OR REPLACE INTO results(scan,created,payload) VALUES(?,?,?)",
    ).bind(scan, now, payload),
  ]);
  return reply(204);
}

export default {
  async scheduled(event, env) {
    await expired(env.DB, Date.now()).run();
  },
  async fetch(request, env) {
    let response;
    try {
      response = await handle(request, env);
    } catch {
      response = reply(503);
    }
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type",
    );
    response.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    response.headers.set("Access-Control-Max-Age", "3600");
    return response;
  },
};
