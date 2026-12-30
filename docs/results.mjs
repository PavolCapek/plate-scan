import { loadCloud } from "./diary.mjs";

const endpoint =
  "https://plate-scan-results.platescan-pc-518317.workers.dev/take";

async function readerKey(code) {
  const bytes = new TextEncoder().encode("plate-scan/results/read/" + code);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// One wait per pending share. Resume immediately when iOS returns to the PWA.
export function waitForResult(scan, status, receive) {
  let stopped = false,
    busy = false,
    timer,
    request;
  const until = Date.now() + 300000;
  function stop() {
    stopped = true;
    clearTimeout(timer);
    request?.abort();
    document.removeEventListener("visibilitychange", poll);
    window.removeEventListener("focus", poll);
    window.removeEventListener("online", poll);
    window.removeEventListener("pageshow", poll);
  }
  async function poll() {
    if (busy || stopped || document.hidden) return;
    clearTimeout(timer);
    if (Date.now() >= until) {
      status(
        "manual",
        "Automatic import timed out. Import the copied result or share again.",
      );
      return stop();
    }
    busy = true;
    let timeout;
    try {
      const session = await loadCloud();
      if (stopped) return;
      if (!session?.code) {
        status(
          "manual",
          "Use the copied result. Connect Cloudflare in Settings for automatic import.",
        );
        return stop();
      }
      const key = await readerKey(session.code);
      if (stopped) return;
      request = new AbortController();
      timeout = setTimeout(() => request.abort(), 8000);
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ scan: scan.id, started: scan.started }),
        signal: request.signal,
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
      });
      if (stopped) return;
      if (response.status === 200) {
        const text = await response.text();
        if (stopped) return;
        stop();
        receive(text);
        return;
      }
      if (response.status === 401) {
        status(
          "manual",
          "Automatic import is disconnected. Import the copied result or reconnect in Settings.",
        );
        return stop();
      }
      if (response.status !== 204) throw Error();
      status("waiting");
    } catch {
      if (!stopped)
        status(
          "retry",
          "Retrying automatic import. You can also use the copied result.",
        );
    } finally {
      clearTimeout(timeout);
      busy = false;
      if (!stopped) timer = setTimeout(poll, 2500);
    }
  }
  document.addEventListener("visibilitychange", poll);
  window.addEventListener("focus", poll);
  window.addEventListener("online", poll);
  window.addEventListener("pageshow", poll);
  poll();
  return stop;
}
