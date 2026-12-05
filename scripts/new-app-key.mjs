// npm run new-app-key -- <app-name> [daily-cap]
// Creates a key for an app and adds it to APP_KEYS in your PRIVATE keys file.
import crypto from "node:crypto";
import fs from "node:fs";
import { loadKeys } from "./lib.mjs";

const [name, cap] = process.argv.slice(2);
if (!name || !/^[a-z0-9-]+$/.test(name)) {
  console.error("Usage: npm run new-app-key -- <app-name> [daily-cap]   (lowercase letters, numbers, hyphens)");
  process.exit(1);
}
const { file, keys } = loadKeys();
const existing = (keys.APP_KEYS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
if (existing.some((e) => e.split(":")[0] === name)) {
  console.error(`An app called "${name}" already exists in APP_KEYS. Remove it first to make a new key.`);
  process.exit(1);
}
const key = `sb_${crypto.randomBytes(24).toString("base64url")}`;
const entry = [name, key, cap].filter(Boolean).join(":");
const line = `APP_KEYS=${[...existing, entry].join(",")}`;

let text = fs.readFileSync(file, "utf8");
text = /^APP_KEYS=.*$/m.test(text) ? text.replace(/^APP_KEYS=.*$/m, line) : `${text.trimEnd()}\n${line}\n`;
fs.writeFileSync(file, text);

console.log(`Added app "${name}"${cap ? ` (cap ${cap}/day)` : ""} to ${file}\n`);
console.log("Put these two lines in that app's environment (.env.local and Vercel):\n");
console.log("SWITCHBOARD_URL=https://<your-switchboard>.vercel.app/v1");
console.log(`SWITCHBOARD_KEY=${key}\n`);
console.log("Then run `npm run sync-keys` so the deployed switchboard knows the new app.");
