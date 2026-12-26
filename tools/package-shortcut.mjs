// Pipe the generated Worker to a private deployment file outside the repository.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createHash, createCipheriv, randomBytes } from "node:crypto";

const dir = homedir() + "/.plate-scan/";
const code = readFileSync(dir + "connection.txt", "utf8").trim();
const file = readFileSync(dir + "Scan food Auto.shortcut");
if (!/^[\w-]{43}$/.test(code) || file.toString("ascii", 0, 4) !== "AEA1")
  throw Error("Check connection and signed Shortcut.");
const hash = text => createHash("sha256").update(text).digest();
const token = hash("plate-scan/shortcut/read/" + code).toString("hex");
const iv = randomBytes(12);
const cipher = createCipheriv("aes-256-gcm", hash("plate-scan/shortcut/file/" + code), iv);
const bytes = Buffer.concat([iv, cipher.update(file), cipher.final(), cipher.getAuthTag()]);
if (process.stdout.isTTY) throw Error("Redirect output to a private file.");
console.log("const tokenHash = %j;", hash(token).toString("hex"));
console.log("const encrypted = %j;", bytes.toString("base64"));
console.log(readFileSync(new URL("../worker/shortcut.mjs", import.meta.url), "utf8"));
