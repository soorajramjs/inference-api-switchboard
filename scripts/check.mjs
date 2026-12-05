// npm run check            -> test every key and model in providers.json
// npm run check -- --list  -> also print the models each provider currently offers
import { fill, loadKeys, registry } from "./lib.mjs";

const { keys } = loadKeys();
const reg = registry();
const showList = process.argv.includes("--list");

for (const p of reg.providers) {
  const key = keys[p.keyEnv];
  const mine = reg.models.filter((m) => m.provider === p.id);
  console.log(`\n== ${p.name} ==`);
  if (!key || (p.needsEnv ?? []).some((n) => !keys[n])) {
    console.log(`  no key (${[p.keyEnv, ...(p.needsEnv ?? [])].join(", ")}) - sign up: ${p.signup}`);
    continue;
  }
  const base = fill(p.baseUrl, keys).replace(/\/$/, "");
  const auth = { Authorization: `Bearer ${key}` };

  let listed = null;
  try {
    const res = await fetch(p.modelsUrl ? fill(p.modelsUrl, keys) : `${base}/models`, { headers: auth });
    if (res.ok) {
      const j = await res.json();
      const rows = j.data ?? j.result ?? j.models ?? [];
      listed = rows.map((r) => String(r.id && !/^[0-9a-f-]{36}$/.test(r.id) ? r.id : (r.name ?? "")).replace(/^models\//, "")).filter(Boolean);
    } else console.log(`  model list: HTTP ${res.status}`);
  } catch (e) {
    console.log(`  model list failed: ${e.message}`);
  }

  for (const m of mine) {
    const inList = listed ? (listed.includes(m.model) ? "listed " : "MISSING") : "?      ";
    let result;
    try {
      const t = Date.now();
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ model: m.model, messages: [{ role: "user", content: "Reply with OK" }], max_tokens: 16 }),
      });
      result = res.ok ? `ok (${Date.now() - t} ms)` : `HTTP ${res.status} ${(await res.text()).slice(0, 140)}`;
    } catch (e) {
      result = e.message;
    }
    console.log(`  [${inList}] ${m.id.padEnd(22)} ${m.model.padEnd(42)} ${result}`);
  }
  if (showList && listed) console.log(`  offers ${listed.length} models:\n    ${listed.slice(0, 80).join("\n    ")}`);
}
// Upstash: the switchboard runs Lua scripts there (1 command per call), so check scripting works.
console.log("\n== Upstash (quota memory) ==");
const uUrl = keys.UPSTASH_REDIS_REST_URL || keys.KV_REST_API_URL;
const uTok = keys.UPSTASH_REDIS_REST_TOKEN || keys.KV_REST_API_TOKEN;
if (!uUrl || !uTok) console.log("  not set - the switchboard will use temporary memory (fine for local tests only)");
else {
  try {
    const res = await fetch(`${uUrl.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${uTok}`, "Content-Type": "application/json" },
      body: JSON.stringify([["EVAL", "redis.call('SET', ARGV[1], '1', 'EX', 30); return redis.call('GET', ARGV[1])", "0", "sb:check"]]),
    });
    const j = await res.json();
    console.log(res.ok && j?.[0]?.result === "1" ? "  ok (scripts work)" : `  problem: ${JSON.stringify(j).slice(0, 200)}`);
  } catch (e) {
    console.log(`  failed: ${e.message}`);
  }
}

console.log('\nMISSING = model id not in the provider\'s list: fix it in providers.json, then set "verified": true.');
