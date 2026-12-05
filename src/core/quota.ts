import { ModelDef, poolOf, settings } from "./registry";
import { memCall, pipeline, runScript } from "./store";
import { dayKey, hourKey, minuteKey } from "./time";

/**
 * Quota tracking per pool (a model, or a group of models sharing one free allowance)
 * at three time scales: per minute, per hour and per day (UTC, when providers reset).
 *
 * Upstash's free tier counts every command (~500K/month), so a normal answered call costs
 * just two: one script to pick a model that has room, one script to record the use.
 */

const DAY_TTL = 9 * 86_400; // 9 days, so the weekly report always has 7 full days
const HOUR_TTL = 2 * 3600;
const MIN_TTL = 120;
const APP_TTL = 35 * 86_400; // per-project history: 30 days on the dashboard

export const k = {
  dayReq: (pool: string, d = dayKey()) => `q:d:${d}:${pool}:req`,
  dayTok: (pool: string, d = dayKey()) => `q:d:${d}:${pool}:tok`,
  hourReq: (pool: string, h = hourKey()) => `q:h:${h}:${pool}:req`,
  hourTok: (pool: string, h = hourKey()) => `q:h:${h}:${pool}:tok`,
  minReq: (pool: string, m = minuteKey()) => `q:m:${m}:${pool}:req`,
  minTok: (pool: string, m = minuteKey()) => `q:m:${m}:${pool}:tok`,
  dayFail: (modelId: string, d = dayKey()) => `q:d:${d}:${modelId}:fail`,
  modelReq: (modelId: string, d = dayKey()) => `q:d:${d}:m:${modelId}:req`,
  appReq: (app: string, d = dayKey()) => `a:d:${d}:${app}:req`,
  appTok: (app: string, d = dayKey()) => `a:d:${d}:${app}:tok`,
  appBusy: (app: string, d = dayKey()) => `a:d:${d}:${app}:busy`,
  appProv: (app: string, provider: string, d = dayKey()) => `a:d:${d}:${app}:p:${provider}`,
  appLast: (app: string) => `a:last:${app}`,
  cool: (modelId: string) => `h:cool:${modelId}`,
  streak: (modelId: string) => `h:streak:${modelId}`,
};

/** Rough token estimate: ~4 characters per token, plus the answer budget. */
export function estimateTokens(messages: unknown, maxTokens?: number) {
  return Math.ceil(JSON.stringify(messages ?? "").length / 4) + (maxTokens ?? settings.defaultMaxTokens);
}

// ---------- PICK: first candidate that isn't paused and has room at every time scale ----------

const PICK_LUA = `
local est = tonumber(ARGV[1]); local s = tonumber(ARGV[2])
local d, h, m = ARGV[3], ARGV[4], ARGV[5]
local function n(key) return tonumber(redis.call('GET', key) or '0') or 0 end
local notes = {}
local idx = 0
local i = 6
while i <= #ARGV do
  idx = idx + 1
  local id, pool = ARGV[i], ARGV[i+1]
  local rpm, rph, rpd = tonumber(ARGV[i+2]), tonumber(ARGV[i+3]), tonumber(ARGV[i+4])
  local tpm, tph, tpd = tonumber(ARGV[i+5]), tonumber(ARGV[i+6]), tonumber(ARGV[i+7])
  i = i + 8
  local cool = redis.call('GET', 'h:cool:' .. id)
  local why = nil
  if cool then why = 'paused (' .. cool .. ')'
  else
    local D, H, M = 'q:d:'..d..':'..pool, 'q:h:'..h..':'..pool, 'q:m:'..m..':'..pool
    if rpd > 0 and n(D..':req') + 1 > rpd * s then why = 'skipped (daily request limit)'
    elseif tpd > 0 and n(D..':tok') + est > tpd * s then why = 'skipped (daily token limit)'
    elseif rph > 0 and n(H..':req') + 1 > rph * s then why = 'skipped (hourly request limit)'
    elseif tph > 0 and n(H..':tok') + est > tph * s then why = 'skipped (hourly token limit)'
    elseif rpm > 0 and n(M..':req') + 1 > rpm then why = 'skipped (per-minute request limit)'
    elseif tpm > 0 and n(M..':tok') + est > tpm then why = 'skipped (per-minute token limit)'
    end
    if not why then
      -- reserve this minute's slot now, so requests arriving in parallel see it
      redis.call('INCRBY', M..':req', 1); redis.call('EXPIRE', M..':req', ${MIN_TTL})
      redis.call('INCRBY', M..':tok', est); redis.call('EXPIRE', M..':tok', ${MIN_TTL})
      table.insert(notes, 1, tostring(idx))
      return notes
    end
  end
  table.insert(notes, id .. ': ' .. why)
end
table.insert(notes, 1, '0')
return notes`;

function pickArgs(list: ModelDef[], est: number) {
  const args: (string | number)[] = [est, settings.quotaSafety, dayKey(), hourKey(), minuteKey()];
  for (const m of list) {
    const L = m.limits;
    args.push(m.id, poolOf(m), L.rpm ?? 0, L.rph ?? 0, L.rpd ?? 0, L.tpm ?? 0, L.tph ?? 0, L.tpd ?? 0);
  }
  return args;
}

function pickMem(list: ModelDef[], est: number): string[] {
  const n = (key: string) => Number(memCall("GET", key) ?? 0) || 0;
  const s = settings.quotaSafety;
  const notes: string[] = [];
  for (let idx = 0; idx < list.length; idx++) {
    const m = list[idx];
    const p = poolOf(m);
    const L = m.limits;
    const cool = memCall("GET", k.cool(m.id));
    let why: string | null = cool ? `paused (${cool})` : null;
    if (!why) {
      if (L.rpd && n(k.dayReq(p)) + 1 > L.rpd * s) why = "skipped (daily request limit)";
      else if (L.tpd && n(k.dayTok(p)) + est > L.tpd * s) why = "skipped (daily token limit)";
      else if (L.rph && n(k.hourReq(p)) + 1 > L.rph * s) why = "skipped (hourly request limit)";
      else if (L.tph && n(k.hourTok(p)) + est > L.tph * s) why = "skipped (hourly token limit)";
      else if (L.rpm && n(k.minReq(p)) + 1 > L.rpm) why = "skipped (per-minute request limit)";
      else if (L.tpm && n(k.minTok(p)) + est > L.tpm) why = "skipped (per-minute token limit)";
    }
    if (!why) {
      memCall("INCRBY", k.minReq(p), 1); memCall("EXPIRE", k.minReq(p), MIN_TTL);
      memCall("INCRBY", k.minTok(p), est); memCall("EXPIRE", k.minTok(p), MIN_TTL);
      return [String(idx + 1), ...notes];
    }
    notes.push(`${m.id}: ${why}`);
  }
  return ["0", ...notes];
}

/** Returns the index of the model to try (or -1 if none has room) plus notes on the ones skipped. */
export async function pick(list: ModelDef[], est: number): Promise<{ index: number; notes: string[] }> {
  if (!list.length) return { index: -1, notes: [] };
  const out = await runScript(PICK_LUA, pickArgs(list, est), () => pickMem(list, est));
  if (!Array.isArray(out)) return { index: 0, notes: ["quota store unavailable - trying without checks"] };
  const [first, ...notes] = out.map(String);
  return { index: Number(first) - 1, notes };
}

// ---------- RECORD: one answered call ----------

const RECORD_LUA = `
local d, h, m, pool, mid, app = ARGV[1], ARGV[2], ARGV[3], ARGV[4], ARGV[5], ARGV[6]
local tok, est, log = tonumber(ARGV[7]), tonumber(ARGV[8]), ARGV[9]
local prov, now = ARGV[10], ARGV[11]
local function add(key, v, ttl) redis.call('INCRBY', key, v); redis.call('EXPIRE', key, ttl) end
add('q:d:'..d..':'..pool..':req', 1, ${DAY_TTL})
add('q:d:'..d..':'..pool..':tok', tok, ${DAY_TTL})
add('q:h:'..h..':'..pool..':req', 1, ${HOUR_TTL})
add('q:h:'..h..':'..pool..':tok', tok, ${HOUR_TTL})
add('q:m:'..m..':'..pool..':tok', tok - est, ${MIN_TTL})
add('q:d:'..d..':m:'..mid..':req', 1, ${DAY_TTL})
add('a:d:'..d..':'..app..':req', 1, ${APP_TTL})
add('a:d:'..d..':'..app..':tok', tok, ${APP_TTL})
add('a:d:'..d..':'..app..':p:'..prov, 1, ${APP_TTL})
redis.call('SET', 'a:last:'..app, now)
redis.call('DEL', 'h:streak:'..mid)
redis.call('LPUSH', 'log:events', log)
redis.call('LTRIM', 'log:events', 0, 299)
return 1`;

export async function recordSuccess(m: ModelDef, tokens: number, est: number, app: string, logEntry: unknown) {
  const p = poolOf(m);
  const tok = Math.max(1, Math.round(tokens));
  const [d, h, mi] = [dayKey(), hourKey(), minuteKey()];
  const log = JSON.stringify(logEntry);
  const now = String(Date.now());
  await runScript(RECORD_LUA, [d, h, mi, p, m.id, app, tok, est, log, m.provider, now], () => {
    const add = (key: string, v: number, ttl: number) => { memCall("INCRBY", key, v); memCall("EXPIRE", key, ttl); };
    add(k.dayReq(p, d), 1, DAY_TTL); add(k.dayTok(p, d), tok, DAY_TTL);
    add(k.hourReq(p, h), 1, HOUR_TTL); add(k.hourTok(p, h), tok, HOUR_TTL);
    add(k.minTok(p, mi), tok - est, MIN_TTL);
    add(k.modelReq(m.id, d), 1, DAY_TTL);
    add(k.appReq(app, d), 1, APP_TTL); add(k.appTok(app, d), tok, APP_TTL);
    add(k.appProv(app, m.provider, d), 1, APP_TTL); memCall("SET", k.appLast(app), now);
    memCall("DEL", k.streak(m.id));
    memCall("LPUSH", "log:events", log); memCall("LTRIM", "log:events", 0, 299);
    return 1;
  });
}

/** A failed call: most providers still count it against the request limits. */
export async function recordFailedCall(m: ModelDef, est: number) {
  const p = poolOf(m);
  await pipeline([
    ["INCRBY", k.dayFail(m.id), 1], ["EXPIRE", k.dayFail(m.id), DAY_TTL],
    ["INCRBY", k.dayReq(p), 1], ["EXPIRE", k.dayReq(p), DAY_TTL],
    ["INCRBY", k.hourReq(p), 1], ["EXPIRE", k.hourReq(p), HOUR_TTL],
    ["INCRBY", k.minTok(p), -est], ["EXPIRE", k.minTok(p), MIN_TTL], // give back the reserved tokens
  ]);
}

/** No provider could answer this project's call (it showed its "busy" fallback). */
export async function recordAppBusy(app: string) {
  await pipeline([["INCRBY", k.appBusy(app), 1], ["EXPIRE", k.appBusy(app), APP_TTL]]);
}
