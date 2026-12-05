import fs from "node:fs";

let loaded = false;

/**
 * Locally, real keys live in a private file OUTSIDE this repo.
 * `.env.local` (git-ignored) holds one line: KEYS_FILE=<path to that file>.
 * On Vercel the keys are project environment variables instead, so nothing is loaded.
 */
export function loadLocalKeys() {
  if (loaded) return;
  loaded = true;
  if (process.env.VERCEL) return;
  const file = process.env.KEYS_FILE;
  if (!file) return;
  if (!fs.existsSync(file)) {
    console.warn(`[switchboard] KEYS_FILE not found: ${file}`);
    return;
  }
  try {
    process.loadEnvFile(file); // never overrides variables that are already set
  } catch (err) {
    console.warn(`[switchboard] could not read KEYS_FILE: ${(err as Error).message}`);
  }
}

export function env(name: string) {
  loadLocalKeys();
  return process.env[name]?.trim() || "";
}
