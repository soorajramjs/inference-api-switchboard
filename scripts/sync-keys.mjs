// npm run sync-keys
// Copies every filled-in value from your PRIVATE keys file into the Vercel project's
// Production environment variables. Values go through stdin, never the command line.
// One-time setup first: `npx vercel login` and `npx vercel link` inside this folder.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadKeys, root } from "./lib.mjs";

if (!fs.existsSync(path.join(root, ".vercel", "project.json"))) {
  console.error("This folder isn't linked to Vercel yet. Run: npx vercel link");
  process.exit(1);
}
const { file, keys } = loadKeys();
const skip = new Set(["KEYS_FILE"]);
const run = (args, input) =>
  spawnSync("npx", ["vercel", ...args], { cwd: root, input, encoding: "utf8", shell: process.platform === "win32" });

let n = 0;
for (const [name, value] of Object.entries(keys)) {
  if (skip.has(name) || !value) continue;
  run(["env", "rm", name, "production", "--yes"]);
  const r = run(["env", "add", name, "production"], value);
  if (r.status === 0) {
    n++;
    console.log(`  set ${name}`);
  } else console.log(`  FAILED ${name}: ${(r.stderr || r.stdout || "").trim().split("\n").pop()}`);
}
console.log(`\n${n} variables synced from ${file}.\nRedeploy for them to take effect: npx vercel --prod`);
