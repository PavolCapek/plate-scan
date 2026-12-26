import { loadCloud } from "./diary.mjs";

const url = "https://plate-scan-shortcut.platescan-pc-518317.workers.dev/download";
const digest = text => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));

export async function shortcutFile(code) {
  const token = new Uint8Array(await digest("plate-scan/shortcut/read/" + code));
  const bearer = Array.from(token, b => b.toString(16).padStart(2, "0")).join("");
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + bearer },
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw Error();
  const data = new Uint8Array(await response.arrayBuffer());
  const key = await crypto.subtle.importKey(
    "raw", await digest("plate-scan/shortcut/file/" + code),
    "AES-GCM", false, ["decrypt"],
  );
  const file = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.subarray(0, 12) }, key, data.subarray(12),
  );
  return new File([file], "Scan food Auto.shortcut", { type: "application/octet-stream" });
}

export function setupShortcut(dialog) {
  const button = document.getElementById("autoShortcut");
  const status = document.getElementById("shortcutStatus");
  const save = document.getElementById("saveShortcut");
  let current;
  dialog.addEventListener("close", () => {
    current = null;
    if (save.href) URL.revokeObjectURL(save.href);
    save.removeAttribute("href");
    save.hidden = true;
    button.hidden = button.disabled = false;
    status.textContent = "";
  });
  button.onclick = async () => {
    const task = current = {};
    button.disabled = true;
    status.textContent = "Preparing download…";
    try {
      const session = await loadCloud();
      if (current !== task) return;
      const file = session?.code && await shortcutFile(session.code);
      if (current !== task) return;
      if (!file) {
        status.textContent = "Connect Cloudflare in Backup & restore, then try again.";
        return;
      }
      save.download = file.name;
      save.href = URL.createObjectURL(file);
      button.hidden = true;
      save.hidden = false;
      status.textContent = "Open Scan food Auto in Files and tap Add Shortcut. Keep this file private.";
      save.click();
    } catch {
      if (current === task) status.textContent = "Couldn’t download the Shortcut. Check your connection and try again.";
    } finally {
      if (current === task) button.disabled = false;
    }
  };
}
