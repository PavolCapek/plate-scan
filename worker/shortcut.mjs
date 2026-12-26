// tools/package-shortcut.mjs supplies the encrypted file and token digest.
const origin = "https://pavolcapek.github.io";
export default {
  async fetch(request) {
    const headers = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization",
      "Cache-Control": "private, no-store",
      "Content-Type": "application/octet-stream",
    };
    const reply = (status, body = null) => new Response(body, { status, headers });
    if (request.headers.get("Origin") !== origin) return reply(403);
    if (new URL(request.url).pathname !== "/download") return reply(404);
    if (request.method === "OPTIONS") return reply(204);
    if (request.method !== "GET") return reply(405);
    const auth = request.headers.get("Authorization") || "";
    if (!/^Bearer [a-f0-9]{64}$/.test(auth)) return reply(401);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(auth.slice(7)));
    const hex = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    if (hex !== tokenHash) return reply(401);
    return reply(200, Uint8Array.from(atob(encrypted), c => c.charCodeAt(0)));
  },
};
