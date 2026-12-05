// npm run try -- [lane] "your message"   e.g.  npm run try -- smart "Give me 3 headlines for a chai brand"
// Sends one request to the switchboard (local by default; set SWITCHBOARD_URL to test the deployed one).
import { loadKeys } from "./lib.mjs";

const args = process.argv.slice(2);
const lane = args.length > 1 ? args[0] : "fast";
const message = args.length > 1 ? args.slice(1).join(" ") : (args[0] ?? "Say hello in five words.");
const { keys } = loadKeys();
const first = (keys.APP_KEYS ?? "").split(",")[0]?.split(":")[1];
const key = process.env.SWITCHBOARD_KEY ?? first;
const url = process.env.SWITCHBOARD_URL ?? "http://localhost:3000/v1";
if (!key) {
  console.error("No app key. Run: npm run new-app-key -- test");
  process.exit(1);
}

const t = Date.now();
const res = await fetch(`${url}/chat/completions`, {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  body: JSON.stringify({ model: lane, messages: [{ role: "user", content: message }] }),
});
const body = await res.json().catch(() => ({}));
console.log(
  `HTTP ${res.status} in ${Date.now() - t} ms · answered by ${res.headers.get("x-switchboard-model") ?? "-"} · attempts ${res.headers.get("x-switchboard-attempts") ?? "-"}`,
);
console.log(body.choices?.[0]?.message?.content ?? JSON.stringify(body, null, 2));
