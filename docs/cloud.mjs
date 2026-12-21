import { localTime } from "./diary.mjs";
import { maxBytes } from "./backup.mjs";
const endpoint =
  "https://plate-scan-backup.platescan-pc-518317.workers.dev/copies";
const chunk = 512 * 1024;
export class Cloud {
  constructor(code) {
    this.code = code;
  }
  async request(path = "", method = "GET", body) {
    const headers = { Authorization: "Bearer " + this.code };
    if (typeof body === "string") headers["Content-Type"] = "application/json";
    const response = await fetch(endpoint + path, {
      method,
      headers,
      body,
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(60000),
    });
    if (response.status === 401)
      throw Error("Check your connection code and reconnect.");
    if (!response.ok)
      throw Error(
        "Cloudflare backup unavailable (" +
          response.status +
          "). Try again later.",
      );
    return response;
  }
  async list() {
    return (await this.request()).json();
  }
  async download({ id, size }) {
    if (!Number.isInteger(size) || size <= 0 || size > maxBytes)
      throw Error("Invalid backup size.");
    const bytes = new Uint8Array(size);
    for (let offset = 0; offset < size; offset += chunk) {
      const response = await this.request("/" + id + "/" + offset / chunk);
      const data = new Uint8Array(await response.arrayBuffer());
      if (data.length !== Math.min(chunk, size - offset))
        throw Error("Incomplete backup download.");
      bytes.set(data, offset);
    }
    return bytes;
  }
  async upload(bytes, device) {
    const size = bytes.length;
    const day = localTime().slice(0, 10);
    const { id } = await (
      await this.request("", "POST", JSON.stringify({ device, day, size }))
    ).json();
    for (let offset = 0; offset < size; offset += chunk)
      await this.request(
        "/" + id + "/" + offset / chunk,
        "PUT",
        bytes.subarray(offset, offset + chunk),
      );
    const copy = await this.download({ id, size });
    if (!copy.every((v, i) => bytes[i] === v))
      throw Error(
        "Backup verification failed. Previous backups are unchanged.",
      );
    await this.request("/" + id + "/verify", "POST");
    return "Backup verified on Cloudflare.";
  }
}
