const origin = "https://pavolcapek.github.io";
const chunk = 512 * 1024;
const uuid = /^[a-f0-9-]{36}$/;
const reply = (status) => new Response(null, { status });

async function handle(request, env) {
  const { method } = request;
  if (method === "OPTIONS") return reply(204);
  const auth = request.headers.get("Authorization") || "";
  if (!/^Bearer [\w-]{43}$/.test(auth)) return reply(401);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(auth.slice(7)),
  );
  const hash = Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  if (!env.CODE_HASH || hash !== env.CODE_HASH) return reply(401);
  const db = env.DB;
  const sql = (q, ...args) =>
    args.length ? db.prepare(q).bind(...args) : db.prepare(q);
  const [, root, id, part] = new URL(request.url).pathname.split("/");
  if (root !== "copies") return reply(404);
  if (!id && method === "GET") {
    const rows = await sql(
      "SELECT id, device, day, size, created AS createdTime FROM copies WHERE ready=1 ORDER BY created DESC",
    ).all();
    return Response.json(rows.results);
  }
  if (!id && method === "POST") {
    const { device, day, size } = await request.json();
    if (
      !uuid.test(device) ||
      !/^\d{4}-\d\d-\d\d$/.test(day) ||
      !Number.isInteger(size) ||
      size < 56 ||
      size > 32 * 1024 * 1024
    )
      return reply(400);
    const next = crypto.randomUUID(),
      now = Date.now();
    await db.batch([
      sql("DELETE FROM copies WHERE ready=0 AND created<?", now - 3600000),
      sql(
        "INSERT INTO copies(id,device,day,created,size) VALUES(?,?,?,?,?)",
        next,
        device,
        day,
        now,
        size,
      ),
    ]);
    return Response.json({ id: next });
  }
  if (!uuid.test(id)) return reply(404);
  const row = await sql("SELECT * FROM copies WHERE id=?", id).first();
  if (!row) return reply(404);
  if (part === "verify" && method === "POST" && !row.ready) {
    // Parts are immutable. Publish only after the client reads back every byte.
    const count = await sql(
      "SELECT COUNT(*) AS n FROM parts WHERE id=?",
      id,
    ).first();
    if (count.n !== Math.ceil(row.size / chunk)) return reply(409);
    await db.batch([
      sql("UPDATE copies SET ready=1 WHERE id=?", id),
      sql(
        `DELETE FROM copies WHERE ready=1 AND device=? AND id IN (
        SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY day ORDER BY created DESC,id DESC) AS position,
          DENSE_RANK() OVER (ORDER BY day DESC) AS age FROM copies WHERE ready=1 AND device=?)
        WHERE position>1 OR age>30)`,
        row.device,
        row.device,
      ),
    ]);
    return reply(204);
  }
  if (!/^\d{1,2}$/.test(part) || Number(part) * chunk >= row.size)
    return reply(400);
  const index = Number(part);
  if (method === "PUT" && !row.ready) {
    const length = Math.min(chunk, row.size - index * chunk);
    if (Number(request.headers.get("Content-Length")) !== length)
      return reply(400);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== length) return reply(400);
    await sql("INSERT INTO parts VALUES(?,?,?)", id, index, bytes).run();
    return reply(204);
  }
  if (method === "GET") {
    const bytes = await sql(
      "SELECT payload FROM parts WHERE id=? AND part=?",
      id,
      index,
    ).first("payload");
    return bytes
      ? new Response(
          bytes instanceof ArrayBuffer ? bytes : new Uint8Array(bytes),
        )
      : reply(404);
  }
  return reply(409);
}
export default {
  async fetch(request, env) {
    if (request.headers.get("Origin") !== origin) return reply(403);
    let response;
    try {
      response = await handle(request, env);
    } catch {
      response = reply(503);
    }
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type",
    );
    response.headers.set(
      "Access-Control-Allow-Methods",
      "GET, PUT, POST, OPTIONS",
    );
    response.headers.set("Access-Control-Max-Age", "3600");
    response.headers.set("Cache-Control", "no-store");
    return response;
  },
};
