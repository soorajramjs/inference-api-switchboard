import { createHash } from "node:crypto";
import { AppInfo } from "./apps";
import { classify, FailKind, LOG_KEY, LogEvent, onFailure, onLaneExhausted } from "./health";
import { estimateTokens, k, pick, recordAppBusy, recordFailedCall, recordSuccess } from "./quota";
import {
  baseUrlOf, getModel, getProvider, isConfigured, LaneDef, lanes, ModelDef, providerKey, settings,
} from "./registry";
import { get, incr, mget, pushLog, set } from "./store";
import { minuteKey } from "./time";

export type ChatBody = Record<string, unknown> & {
  model?: string;
  messages?: { role: string; content: unknown }[];
  stream?: boolean;
  max_tokens?: number;
  user?: string;
  response_format?: { type?: string };
};

/** Request fields passed on to providers (everything else is dropped). */
const PASS = [
  "messages", "temperature", "top_p", "max_tokens", "max_completion_tokens", "stop", "seed",
  "response_format", "tools", "tool_choice", "frequency_penalty", "presence_penalty", "stream",
];

export function errorResponse(status: number, message: string, type: string, extra: Record<string, unknown> = {}) {
  return Response.json({ error: { message, type, ...extra } }, { status });
}

/** Ordered candidate models for a lane. Within a tier, the starting model rotates to spread load. */
async function candidates(laneName: string): Promise<{ lane: LaneDef; list: ModelDef[] } | null> {
  let lane = lanes[laneName];
  if (!lane) {
    const pinned = getModel(laneName); // apps may pin one model by its registry id
    if (!pinned) return null;
    lane = { description: "pinned", tiers: [[pinned.id]] };
  }
  const tiers = lane.tiers.map((t) =>
    t.map(getModel).filter((m): m is ModelDef => !!m && isConfigured(getProvider(m.provider)!)),
  );
  // Shuffle within each tier so load spreads evenly (no store command needed).
  const list = tiers.flatMap((t) => {
    if (t.length < 2) return t;
    const start = Math.floor(Math.random() * t.length);
    return [...t.slice(start), ...t.slice(0, start)];
  });
  return { lane, list };
}

function stripFences(s: string) {
  const m = s.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1] : s.trim();
}

export async function routeChat(body: ChatBody, app: AppInfo, opts: { cacheTtl: number }): Promise<Response> {
  const started = Date.now();
  const laneName = String(body.model ?? "");
  const found = await candidates(laneName);
  if (!found)
    return errorResponse(400, `Unknown lane "${laneName}". Use one of: ${Object.keys(lanes).join(", ")}`, "invalid_lane");
  if (!Array.isArray(body.messages) || !body.messages.length)
    return errorResponse(400, "messages is required", "invalid_request");
  const { lane, list } = found;
  if (!list.length)
    return errorResponse(503, `No provider keys are set up for lane "${laneName}"`, "not_configured");

  // Per-app daily cap and per-visitor rate limit, so one app or one person can't drain the pool.
  if (app.dailyCap) {
    const [used] = await mget([k.appReq(app.name)]);
    if (used >= app.dailyCap) return errorResponse(429, `Daily cap reached for app "${app.name}"`, "app_cap");
  }
  if (body.user) {
    const n = await incr(`ul:${app.name}:${String(body.user)}:${minuteKey()}`, 1, 120);
    if (n > settings.userPerMinute) return errorResponse(429, "Too many requests from this user, slow down", "user_rate_limit");
  }

  // JSON lane: ask for JSON mode, and make sure the prompt says "JSON" (some providers require it).
  const wantJson = !!lane.json || /json/.test(body.response_format?.type ?? "");
  const messages = [...body.messages];
  if (lane.json) {
    body.response_format ??= { type: "json_object" };
    if (!JSON.stringify(messages).toLowerCase().includes("json"))
      messages.unshift({ role: "system", content: "Respond only with valid JSON." });
  }
  const payload: Record<string, unknown> = {};
  for (const f of PASS) if (body[f] !== undefined) payload[f] = body[f];
  payload.messages = messages;

  const stream = !!body.stream;
  const cacheKey = !stream && opts.cacheTtl > 0
    ? `c:${createHash("sha256").update(JSON.stringify([laneName, payload])).digest("hex")}`
    : null;
  if (cacheKey) {
    const hit = await get(cacheKey);
    if (hit) {
      await pushLog(LOG_KEY, { t: Date.now(), app: app.name, lane: laneName, ok: true, kind: "cache", ms: Date.now() - started } satisfies LogEvent);
      return new Response(hit, { headers: { "content-type": "application/json", "x-switchboard-cache": "hit" } });
    }
  }

  const est = estimateTokens(messages, body.max_tokens);
  const deadline = started + settings.totalBudgetMs;
  const notes: string[] = [];

  let queue = list;
  while (queue.length) {
    const remaining = deadline - Date.now();
    if (remaining < 3000) { notes.push("out of time"); break; }

    // One store command checks pauses and minute/hour/day limits for the whole queue.
    const picked = await pick(queue, est);
    notes.push(...picked.notes);
    if (picked.index < 0) break;
    const m = queue[picked.index];
    queue = queue.slice(picked.index + 1);

    const p = getProvider(m.provider)!;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(settings.attemptTimeoutMs, remaining));
    let kind: FailKind | null = null;
    let detail = "";
    let retryAfter: number | undefined;

    try {
      const res = await fetch(`${baseUrlOf(p)}/chat/completions`, {
        method: "POST",
        signal: ctrl.signal,
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${providerKey(p)}`,
          "Content-Type": "application/json",
          ...(p.id === "openrouter" ? { "X-Title": "Inference Switchboard" } : {}),
        },
        body: JSON.stringify({ ...payload, model: m.model }),
      });

      if (!res.ok) {
        detail = (await res.text()).slice(0, 1000);
        kind = classify(res.status, detail);
        retryAfter = Number(res.headers.get("retry-after")) || undefined;
        detail = `HTTP ${res.status}: ${detail}`;
      } else if (stream && res.body) {
        clearTimeout(timer); // the timeout only guards the wait for the first byte
        return streamThrough(res.body, m, app, laneName, est, started, notes);
      } else {
        const json = await res.json();
        const msg = json?.choices?.[0]?.message;
        const content: string = typeof msg?.content === "string" ? msg.content : "";
        if (!content.trim() && !msg?.tool_calls?.length) {
          kind = "bad_output"; detail = "empty answer";
        } else if (wantJson && content) {
          try {
            const clean = stripFences(content);
            JSON.parse(clean);
            msg.content = clean;
          } catch {
            kind = "bad_output"; detail = "answer was not valid JSON";
          }
        }
        if (!kind) {
          clearTimeout(timer);
          const tokens = Number(json?.usage?.total_tokens) || est;
          await recordSuccess(m, tokens, est, app.name, {
            t: Date.now(), app: app.name, lane: laneName, model: m.id, ok: true, ms: Date.now() - started,
            detail: notes.length ? notes.join("; ") : undefined,
          } satisfies LogEvent);
          const text = JSON.stringify(json);
          if (cacheKey) await set(cacheKey, text, opts.cacheTtl);
          return new Response(text, { headers: answerHeaders(m, notes.length + 1) });
        }
      }
    } catch (err) {
      kind = ctrl.signal.aborted ? "timeout" : "server";
      detail = ctrl.signal.aborted ? "timed out" : (err as Error).message;
    } finally {
      clearTimeout(timer);
    }

    notes.push(`${m.id}: ${kind} (${detail.slice(0, 120)})`);
    await Promise.all([recordFailedCall(m, est), onFailure(m, kind!, detail, retryAfter)]);
  }

  await Promise.all([onLaneExhausted(laneName, notes), recordAppBusy(app.name)]);
  await pushLog(LOG_KEY, {
    t: Date.now(), app: app.name, lane: laneName, ok: false, kind: "exhausted", ms: Date.now() - started, detail: notes.join("; "),
  } satisfies LogEvent);
  const res = errorResponse(503, "All providers are busy right now. Try again shortly.", "switchboard_exhausted", { attempts: notes });
  res.headers.set("retry-after", "60");
  return res;
}

function answerHeaders(m: ModelDef, attempts: number) {
  return {
    "content-type": "application/json",
    "x-switchboard-model": m.id,
    "x-switchboard-provider": m.provider,
    "x-switchboard-attempts": String(attempts),
  };
}

/** Pass the provider's stream straight to the app, reading token usage from it on the way. */
function streamThrough(
  body: ReadableStream<Uint8Array>, m: ModelDef, app: AppInfo, lane: string, est: number, started: number, notes: string[],
) {
  const decoder = new TextDecoder();
  let buffer = "";
  let tokens = 0;
  const tap = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctrl) {
      ctrl.enqueue(chunk);
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:") || !line.includes("usage")) continue;
        try {
          const t = JSON.parse(line.slice(5).trim())?.usage?.total_tokens;
          if (t) tokens = Number(t);
        } catch { /* partial or non-JSON line */ }
      }
    },
    async flush() {
      await recordSuccess(m, tokens || est, est, app.name, {
        t: Date.now(), app: app.name, lane, model: m.id, ok: true, ms: Date.now() - started,
        detail: notes.length ? notes.join("; ") : "stream",
      } satisfies LogEvent);
    },
  });
  return new Response(body.pipeThrough(tap), {
    headers: { ...answerHeaders(m, notes.length + 1), "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
}
