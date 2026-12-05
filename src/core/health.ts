import { escapeHtml, sendEmail } from "./email";
import { getProvider, ModelDef, settings } from "./registry";
import { del, get, incr, pushLog, set, setOnce } from "./store";
import { dayKey, secondsToUtcMidnight } from "./time";

export type FailKind =
  | "rate_limit"   // 429: out of quota for now - expected, no alert
  | "auth"         // 401/403: key is wrong or revoked - alert at once
  | "model_gone"   // model removed or renamed - alert at once
  | "server"       // provider error (5xx)
  | "timeout"
  | "bad_output"   // empty answer or broken JSON
  | "bad_request"; // provider rejected this particular request (e.g. too long)

export const LOG_KEY = "log:events";

export type LogEvent = {
  t: number;
  app: string;
  lane: string;
  model?: string;
  ok: boolean;
  kind?: FailKind | "exhausted" | "cache";
  ms?: number;
  detail?: string;
};

export function classify(status: number, body: string): FailKind {
  const b = body.toLowerCase();
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth";
  // Some providers (Gemini) answer a bad key with 400 instead of 401.
  if (status === 400 && /api[ _-]?key|unauthenticated|unauthori[sz]ed|permission denied/.test(b)) return "auth";
  if (
    status === 404 ||
    /decommission|deprecat|no longer (supported|available)|model .*not (found|exist)|does not exist|unknown model|invalid model/.test(b)
  )
    return "model_gone";
  if (status >= 500) return "server";
  if (status === 400 || status === 413 || status === 422) return "bad_request";
  return "server";
}

const coolKey = (id: string) => `h:cool:${id}`;
const streakKey = (id: string) => `h:streak:${id}`;

/** Is this model paused? Returns the reason, or null if it can be used. */
export async function pausedReason(modelId: string) {
  return get(coolKey(modelId));
}

export async function pause(modelId: string, seconds: number, reason: string) {
  await set(coolKey(modelId), reason, seconds);
}

export async function onSuccess(m: ModelDef) {
  await del(streakKey(m.id));
}

export async function onFailure(m: ModelDef, kind: FailKind, detail: string, retryAfterSec?: number) {
  const provider = getProvider(m.provider)?.name ?? m.provider;
  const where = `${provider} - ${m.model}`;

  switch (kind) {
    case "rate_limit": {
      const daily = /per ?day|daily|\brpd\b|\btpd\b/i.test(detail);
      await pause(m.id, daily ? secondsToUtcMidnight() : retryAfterSec || 60, daily ? "daily quota used up" : "rate limited");
      return;
    }
    case "auth":
      await pause(m.id, 3600, "key rejected");
      await urgentAlert(`auth:${m.provider}`, `Key rejected by ${provider}`,
        `<p><b>${escapeHtml(provider)}</b> rejected the API key (${escapeHtml(where)}).</p>
         <p>The switchboard has paused it for an hour and is using other providers.</p>
         <p>Fix: check or replace <code>${escapeHtml(getProvider(m.provider)?.keyEnv ?? "")}</code> in your private keys file, then run <code>npm run sync-keys</code>.</p>
         <p>Provider said: <code>${escapeHtml(detail.slice(0, 400))}</code></p>`);
      return;
    case "model_gone":
      await pause(m.id, 6 * 3600, "model not available");
      await urgentAlert(`gone:${m.id}`, `Model may be retired: ${m.model}`,
        `<p><b>${escapeHtml(where)}</b> looks removed or renamed.</p>
         <p>It is paused and other models are answering. Update <code>providers.json</code> (model id <code>${escapeHtml(m.id)}</code>).</p>
         <p>Provider said: <code>${escapeHtml(detail.slice(0, 400))}</code></p>`);
      return;
    case "bad_request":
      return; // this request's fault, not the model's
    default: {
      const streak = await incr(streakKey(m.id), 1, 1800);
      if (streak >= settings.failStreakToPause) await pause(m.id, 300, `failing (${kind})`);
      if (streak >= settings.failStreakToAlert)
        await urgentAlert(`streak:${m.id}`, `Failing continuously: ${where}`,
          `<p><b>${escapeHtml(where)}</b> has failed <b>${streak} times in a row</b> (latest: ${kind}).</p>
           <p>Other providers are covering. If this continues, check the provider's status page or swap the model in <code>providers.json</code>.</p>
           <p>Latest error: <code>${escapeHtml(detail.slice(0, 400))}</code></p>`);
    }
  }
}

/** Called when no provider in a lane could answer. */
export async function onLaneExhausted(lane: string, attempts: string[]) {
  await incr(`x:d:${dayKey()}:${lane}`, 1, 9 * 86_400); // for the weekly report
  const n = await incr(`h:lanedown:${lane}`, 1, 900);
  if (n >= settings.laneDownToAlert)
    await urgentAlert(`lane:${lane}`, `Switchboard lane "${lane}" is down`,
      `<p>No provider could answer the <b>${escapeHtml(lane)}</b> lane <b>${n} times in the last 15 minutes</b>.</p>
       <p>Your apps are showing their "busy" fallback.</p>
       <p>Last attempts:</p><ul>${attempts.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>
       <p>Usually this means free quotas are used up for today (they reset at 5:30 AM IST). If it happens often, add another provider key.</p>`);
}

/** Sends at most one email per issue per cooldown window, so a bad day doesn't flood the inbox. */
export async function urgentAlert(issue: string, subject: string, html: string) {
  const first = await setOnce(`h:alerted:${issue}`, "1", settings.alertCooldownHours * 3600);
  if (!first) return;
  await pushLog(LOG_KEY, { t: Date.now(), app: "-", lane: "-", ok: false, kind: "server", detail: `ALERT: ${subject}` } satisfies LogEvent);
  await sendEmail(`[Switchboard] ${subject}`,
    `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5">${html}
     <p style="color:#777;font-size:12px">You'll get at most one email about this issue every ${settings.alertCooldownHours} hours.</p></div>`);
}
