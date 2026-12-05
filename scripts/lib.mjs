// Shared helpers for the command-line scripts. Plain Node, no dependencies.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

/** The private keys file: KEYS_FILE from the environment, or from .env.local. */
export function keysFilePath() {
  if (process.env.KEYS_FILE) return process.env.KEYS_FILE;
  const local = path.join(root, ".env.local");
  if (fs.existsSync(local)) return parseEnv(fs.readFileSync(local, "utf8")).KEYS_FILE;
  return undefined;
}

export function loadKeys() {
  const file = keysFilePath();
  if (!file || !fs.existsSync(file)) {
    console.error(`Keys file not found${file ? `: ${file}` : ""}.\nPut KEYS_FILE=<path to your private keys.env> in .env.local`);
    process.exit(1);
  }
  return { file, keys: parseEnv(fs.readFileSync(file, "utf8")) };
}

export function registry() {
  return JSON.parse(fs.readFileSync(path.join(root, "providers.json"), "utf8"));
}

export function fill(template, keys) {
  return template.replace(/\{([A-Z0-9_]+)\}/g, (_, n) => keys[n] ?? "");
}
