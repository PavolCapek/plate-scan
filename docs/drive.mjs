import { maxBytes } from "./backup.mjs";
import { localTime } from "./diary.mjs";

// Public web client, restricted to the Pages origin. No client secret or refresh token.
const clientId =
  "164058041931-qjcas0iig03s4iq8v8vs7chvltr9vcb7.apps.googleusercontent.com";
const scope = "https://www.googleapis.com/auth/drive.appdata";
const host = "https://www.googleapis.com";
const api = host + "/drive/v3/";
const mime = "application/octet-stream";
const pattern =
  /^platescan-([a-f0-9-]{36})-(\d{4}-\d\d-\d\d)\.(platescan|pending)$/;

export function loadGoogle() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    const fail = () => {
      script.remove();
      reject(
        Error("Couldn’t load Google. Check your connection and try again."),
      );
    };
    const timer = setTimeout(fail, 15000);
    script.onerror = () => {
      clearTimeout(timer);
      fail();
    };
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    document.head.append(script);
  });
}

// Must run directly inside a tap for Safari to permit the Google popup.
export async function connectDrive(signal) {
  const oauth = window.google.accounts.oauth2;
  const response = await new Promise((resolve, reject) => {
    signal.addEventListener(
      "abort",
      () => reject(Error("Sign-in cancelled.")),
      { once: true },
    );
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope,
      include_granted_scopes: false,
      callback: resolve,
      error_callback: () =>
        reject(
          Error("Sign-in closed or blocked. Allow pop-ups and try again."),
        ),
    });
    client.requestAccessToken({ prompt: "select_account" });
  });
  if (!response.access_token || !oauth.hasGrantedAllScopes(response, scope))
    throw Error(
      "Allow access to Plate Scan’s private Drive folder to connect.",
    );
  signal.throwIfAborted();
  const drive = new Drive(response.access_token, Number(response.expires_in));
  const about = await drive.request(
    api + "about?fields=user(permissionId,displayName)",
  );
  const { user } = await about.json();
  if (!user?.permissionId) throw Error("Couldn’t identify the Drive account.");
  drive.user = user;
  return drive;
}

export function retention(files, device, day) {
  // Files are newest first. The verified upload supersedes this day's earlier
  // copies. Ignore all other installations, including those from an old phone.
  const keep = new Set([day]);
  return files.filter((file) => {
    if (file.device !== device) return false;
    if (file.pending)
      return Date.parse(file.createdTime) < Date.now() - 86400000;
    if (keep.has(file.day) || keep.size >= 30) return true;
    keep.add(file.day);
    return false;
  });
}

export class Drive {
  #token;
  constructor(token, seconds) {
    this.#token = token;
    this.expires = Date.now() + seconds * 1000 - 30000;
  }
  get active() {
    return Date.now() < this.expires;
  }
  async request(url, options = {}) {
    if (!this.active) throw Error("Reconnect Google Drive to continue.");
    const result = await fetch(url, {
      ...options,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(90000),
      headers: { ...options.headers, Authorization: "Bearer " + this.#token },
    });
    if (result.status === 401) {
      this.expires = 0;
      throw Error("Google access expired. Reconnect Google Drive.");
    }
    if (!result.ok)
      throw Error(
        "Google Drive error (" +
          result.status +
          "). Check access and storage, then retry.",
      );
    return result;
  }

  async list() {
    const files = [];
    const query = new URLSearchParams({
      spaces: "appDataFolder",
      q: "trashed = false and name contains 'platescan-'",
      fields: "nextPageToken,incompleteSearch,files(id,name,createdTime,size)",
      pageSize: "1000",
    });
    for (;;) {
      const result = await this.request(api + "files?" + query);
      const page = await result.json();
      if (page.incompleteSearch)
        throw Error("Incomplete Drive listing. Try again.");
      for (const file of page.files) {
        const match = pattern.exec(file.name);
        if (match)
          files.push({
            ...file,
            device: match[1],
            day: match[2],
            pending: match[3] === "pending",
          });
      }
      if (!page.nextPageToken) break;
      query.set("pageToken", page.nextPageToken);
    }
    return files.sort(
      (a, b) => Date.parse(b.createdTime) - Date.parse(a.createdTime),
    );
  }

  async download(file) {
    if (!(file.size > 0 && file.size <= maxBytes))
      throw Error("Invalid backup size.");
    const result = await this.request(
      api + "files/" + encodeURIComponent(file.id) + "?alt=media",
    );
    const bytes = new Uint8Array(await result.arrayBuffer());
    if (bytes.length !== Number(file.size))
      throw Error("Incomplete download. Try again.");
    return bytes;
  }

  async upload(bytes, device, previous) {
    const day = localTime().slice(0, 10);
    const prefix = "platescan-" + device + "-" + day;
    const session = await this.request(
      host + "/upload/drive/v3/files?uploadType=resumable&fields=id,size",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Upload-Content-Type": mime,
        },
        body: JSON.stringify({
          name: prefix + ".pending",
          parents: ["appDataFolder"],
          mimeType: mime,
        }),
      },
    );
    const location = session.headers.get("Location");
    if (!location?.startsWith(host + "/upload/drive/v3/files?"))
      throw Error("Couldn’t start a Drive upload.");
    const saved = await this.request(location, {
      method: "PUT",
      headers: { "Content-Type": mime },
      body: bytes,
    });
    const file = await saved.json();
    if (!file.id) throw Error("Drive didn’t confirm the upload.");
    const copy = await this.download({ id: file.id, size: bytes.length });
    if (copy.length !== bytes.length || !copy.every((v, i) => v === bytes[i]))
      throw Error(
        "Backup verification failed. Previous backups are unchanged.",
      );
    // Promote only a fully verified file. Limit cleanup to files observed before
    // this upload so concurrent backups cannot delete one another.
    await this.request(api + "files/" + encodeURIComponent(file.id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: prefix + ".platescan" }),
    });
    for (const old of retention(previous, device, day)) {
      try {
        await this.request(api + "files/" + encodeURIComponent(old.id), {
          method: "DELETE",
        });
      } catch {
        return "Backup verified. Older copies will be cleaned up on the next backup.";
      }
    }
    return "Backup verified on Google Drive.";
  }
}
