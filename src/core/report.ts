import { escapeHtml } from "./email";
import { baseUrlOf, fillEnv, isConfigured, models, providerKey, providers, ProviderDef } from "./registry";
import { appStats, laneOutages, modelStats } from "./stats";

export type ModelCheck = { id: string; model: string; listed: boolean | null; ping: "ok" | string };
export type ProviderCheck = { id: string; name: string; status: "ok" | "no key" | "problem"; models: ModelCheck[]; note?: string };

async function listProviderModels(p: ProviderDef): Promise<Set<string> | null> {
  const url = p.modelsUrl ? fillEnv(p.modelsUrl) : `${baseUrlOf(p)}/models`;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${providerKey(p)}` }, cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const j = await res.json();
    const rows: { id?: string; name?: string }[] = j.data ?? j.result ?? j.models ?? [];
    return new Set(rows.map((r) => String(r.id && !/^[0-9a-f-]{36}$/.test(r.id) ? r.id : (r.name ?? "")).replace(/^models\//, "")).filter(Boolean));
  } catch {
    return null;
  }
}

/** One tiny test message (a few tokens) to prove the key and model work. */
async function ping(p: ProviderDef, model: string): Promise<string> {
  try {
    const res = await fetch(`${baseUrlOf(p)}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${providerKey(p)}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "user", content: "Reply with OK" }], max_tokens: 16 }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (res.ok) return "ok";
    return `HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`;
  } catch (err) {
    return (err as Error).name === "TimeoutError" ? "timed out" : (err as Error).message;
  }
}

export async function checkProviders(): Promise<ProviderCheck[]> {
  return Promise.all(
    providers.map(async (p) => {
      const mine = models.filter((m) => m.provider === p.id);
      if (!isConfigured(p))
        return { id: p.id, name: p.name, status: "no key" as const, models: mine.map((m) => ({ id: m.id, model: m.model, listed: null, ping: "no key" })) };
      const listed = await listProviderModels(p);
      const checks: ModelCheck[] = [];
      for (const m of mine) {
        checks.push({ id: m.id, model: m.model, listed: listed ? listed.has(m.model) : null, ping: await ping(p, m.model) });
      }
      const bad = checks.some((c) => c.ping !== "ok" && !c.ping.startsWith("HTTP 429"));
      return { id: p.id, name: p.name, status: bad ? ("problem" as const) : ("ok" as const), models: checks,
        note: listed ? undefined : "could not read the provider's model list" };
    }),
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const n = (x: number) => x.toLocaleString("en-IN");

export async function weeklyReport() {
  const [checks, stats, apps, outages] = await Promise.all([checkProviders(), modelStats(7), appStats(), laneOutages(7)]);

  const problems: string[] = [];
  for (const c of checks)
    for (const m of c.models) {
      if (m.ping === "no key") continue;
      if (m.listed === false) problems.push(`<b>${escapeHtml(c.name)}</b>: model <code>${escapeHtml(m.model)}</code> is no longer in the provider's list. Likely retired - update providers.json.`);
      if (m.ping !== "ok" && !m.ping.startsWith("HTTP 429")) problems.push(`<b>${escapeHtml(c.name)}</b>: test message to <code>${escapeHtml(m.model)}</code> failed - ${escapeHtml(m.ping)}`);
    }
  for (const s of stats)
    if (s.configured && s.peakDayShare >= 0.8)
      problems.push(`<b>${escapeHtml(s.providerName)}</b> (${escapeHtml(s.model)}) hit ${pct(s.peakDayShare)} of its daily free limit on its busiest day. Consider another provider key.`);
  for (const o of outages)
    if (o.week > 0) problems.push(`Lane <b>${escapeHtml(o.lane)}</b> ran out of providers ${o.week} time(s) this week.`);

  const missing = checks.filter((c) => c.status === "no key").map((c) => c.name);
  const totalCalls = stats.reduce((a, s) => a + s.weekReq, 0);

  const th = 'style="text-align:left;padding:6px 10px;border-bottom:2px solid #222;font-size:13px"';
  const td = 'style="padding:6px 10px;border-bottom:1px solid #ddd;font-size:13px"';

  const modelRows = stats.filter((s) => s.configured).map((s) => `<tr>
      <td ${td}>${escapeHtml(s.providerName)}<br><span style="color:#777">${escapeHtml(s.model)}</span></td>
      <td ${td}>${n(s.weekReq)}</td><td ${td}>${n(s.weekFail)}</td>
      <td ${td}>${s.limits.rpd || s.limits.tpd ? pct(s.peakDayShare) : "-"}</td></tr>`).join("");

  const checkRows = checks.flatMap((c) => c.models.map((m) => `<tr>
      <td ${td}>${escapeHtml(c.name)}</td><td ${td}><code>${escapeHtml(m.model)}</code></td>
      <td ${td}>${m.listed === null ? "-" : m.listed ? "listed" : "<b style='color:#b00'>missing</b>"}</td>
      <td ${td}>${m.ping === "ok" ? "✅ ok" : m.ping === "no key" ? "no key" : `<span style="color:#b00">${escapeHtml(m.ping.slice(0, 80))}</span>`}</td></tr>`)).join("");

  const appRows = apps.map((a) => `<tr><td ${td}>${escapeHtml(a.name)}</td><td ${td}>${n(a.weekReq)}</td><td ${td}>${n(a.weekTok)}</td></tr>`).join("");

  const html = `<div style="font-family:system-ui,sans-serif;max-width:720px;color:#111">
    <h2 style="margin:0 0 4px">API Check Report</h2>
    <p style="margin:0 0 16px;color:#555">Last 7 days · ${n(totalCalls)} answered calls · ${problems.length ? `<b style="color:#b00">${problems.length} thing(s) need attention</b>` : "<b style='color:#070'>all clear</b>"}</p>
    ${problems.length ? `<h3>Needs attention</h3><ul>${problems.map((p) => `<li style="margin-bottom:6px">${p}</li>`).join("")}</ul>` : ""}
    <h3>Usage by model</h3>
    <table style="border-collapse:collapse;width:100%"><tr><th ${th}>Model</th><th ${th}>Answered</th><th ${th}>Failed</th><th ${th}>Busiest day vs free limit</th></tr>${modelRows || `<tr><td ${td} colspan=4>No usage yet</td></tr>`}</table>
    <h3>Usage by app</h3>
    <table style="border-collapse:collapse;width:100%"><tr><th ${th}>App</th><th ${th}>Calls</th><th ${th}>Tokens</th></tr>${appRows || `<tr><td ${td} colspan=3>No apps registered</td></tr>`}</table>
    <h3>Key and model check (run just now)</h3>
    <table style="border-collapse:collapse;width:100%"><tr><th ${th}>Provider</th><th ${th}>Model</th><th ${th}>In provider list</th><th ${th}>Test message</th></tr>${checkRows}</table>
    ${missing.length ? `<p style="color:#555">No key yet: ${missing.map(escapeHtml).join(", ")}.</p>` : ""}
  </div>`;

  return {
    subject: `[Switchboard] API Check Report - ${problems.length ? `${problems.length} to fix` : "all clear"}`,
    html,
    problems: problems.length,
  };
}
