import { env } from "./env";

/**
 * Tiny key-value store. Uses Upstash Redis (free, REST) when configured,
 * otherwise an in-memory map (fine for local testing; resets on restart).
 */
type Cmd = (string | number)[];

const mem = new Map<string, { v: string | string[]; exp?: number }>();

function memGet(k: string) {
  const e = mem.get(k);
  if (!e) return undefined;
  if (e.exp && e.exp < Date.now()) {
    mem.delete(k);
    return undefined;
  }
  return e;
}

function memExec(c: Cmd): unknown {
  const [op, k, ...a] = c.map(String);
  switch (op.toUpperCase()) {
    case "GET": {
      const e = memGet(k);
      return typeof e?.v === "string" ? e.v : null;
    }
    case "MGET":
      return [k, ...a].map((key) => {
        const e = memGet(key);
        return typeof e?.v === "string" ? e.v : null;
      });
    case "SET": {
      const nx = a.includes("NX");
      if (nx && memGet(k)) return null;
      const exI = a.indexOf("EX");
      mem.set(k, { v: a[0], exp: exI >= 0 ? Date.now() + Number(a[exI + 1]) * 1000 : undefined });
      return "OK";
    }
    case "INCRBY":
    case "INCR": {
      const e = memGet(k);
      const n = Number(typeof e?.v === "string" ? e.v : 0) + (op.toUpperCase() === "INCR" ? 1 : Number(a[0]));
      mem.set(k, { v: String(n), exp: e?.exp });
      return n;
    }
    case "EXPIRE": {
      const e = memGet(k);
      if (e) e.exp = Date.now() + Number(a[0]) * 1000;
      return e ? 1 : 0;
    }
    case "DEL":
      return mem.delete(k) ? 1 : 0;
    case "LPUSH": {
      const e = memGet(k);
      const list = Array.isArray(e?.v) ? e!.v as string[] : [];
      list.unshift(...a.reverse());
      mem.set(k, { v: list, exp: e?.exp });
      return list.length;
    }
    case "LTRIM": {
      const e = memGet(k);
      if (Array.isArray(e?.v)) e!.v = (e!.v as string[]).slice(Number(a[0]), Number(a[1]) + 1);
      return "OK";
    }
    case "LRANGE": {
      const e = memGet(k);
      if (!Array.isArray(e?.v)) return [];
      const end = Number(a[1]);
      return (e!.v as string[]).slice(Number(a[0]), end < 0 ? undefined : end + 1);
    }
    default:
      throw new Error(`memory store: unsupported ${op}`);
  }
}

function upstash() {
  const url = env("UPSTASH_REDIS_REST_URL") || env("KV_REST_API_URL");
  const token = env("UPSTASH_REDIS_REST_TOKEN") || env("KV_REST_API_TOKEN");
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export function storeMode() {
  return upstash() ? "upstash" : "memory";
}

/** Run several commands in one round trip. Never throws: a store outage must not stop answers. */
export async function pipeline(cmds: Cmd[]): Promise<unknown[]> {
  if (!cmds.length) return [];
  const u = upstash();
  if (!u) return cmds.map(memExec);
  try {
    const res = await fetch(`${u.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${u.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(cmds.map((c) => c.map(String))),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`upstash ${res.status}`);
    const out = (await res.json()) as { result?: unknown; error?: string }[];
    return out.map((r) => (r.error ? null : r.result));
  } catch (err) {
    console.warn(`[switchboard] store error: ${(err as Error).message}`);
    return cmds.map(() => null);
  }
}

/** Synchronous access to the in-memory store (used by the memory twin of each Lua script). */
export function memCall(...c: Cmd): unknown {
  return memExec(c);
}

/**
 * Run a Lua script as ONE Upstash command (the free tier counts commands, ~500K a month),
 * or its JavaScript twin when running on the in-memory store. Returns null if the store is down.
 */
export async function runScript(lua: string, args: (string | number)[], memTwin: () => unknown): Promise<unknown> {
  if (!upstash()) return memTwin();
  const [v] = await pipeline([["EVAL", lua, 0, ...args]]);
  return v;
}

export async function get(key: string) {
  const [v] = await pipeline([["GET", key]]);
  return (v as string | null) ?? null;
}

export async function mget(keys: string[]): Promise<number[]> {
  if (!keys.length) return [];
  const [v] = await pipeline([["MGET", ...keys]]);
  const arr = Array.isArray(v) ? v : keys.map(() => null);
  return arr.map((x) => Number(x ?? 0) || 0);
}

export async function set(key: string, value: string, ttlSec?: number) {
  await pipeline([ttlSec ? ["SET", key, value, "EX", Math.max(1, Math.ceil(ttlSec))] : ["SET", key, value]]);
}

/** Set only if missing. Returns true when this call created it. */
export async function setOnce(key: string, value: string, ttlSec: number) {
  const [v] = await pipeline([["SET", key, value, "NX", "EX", Math.max(1, Math.ceil(ttlSec))]]);
  return v === "OK";
}

export async function del(key: string) {
  await pipeline([["DEL", key]]);
}

export async function incr(key: string, by = 1, ttlSec?: number) {
  const cmds: Cmd[] = [["INCRBY", key, by]];
  if (ttlSec) cmds.push(["EXPIRE", key, Math.ceil(ttlSec)]);
  const [v] = await pipeline(cmds);
  return Number(v ?? 0);
}

export async function pushLog(key: string, entry: unknown, keep = 300) {
  await pipeline([
    ["LPUSH", key, JSON.stringify(entry)],
    ["LTRIM", key, 0, keep - 1],
  ]);
}

export async function readLog<T>(key: string, count = 100): Promise<T[]> {
  const [v] = await pipeline([["LRANGE", key, 0, count - 1]]);
  return (Array.isArray(v) ? v : []).flatMap((s) => {
    try {
      return [JSON.parse(String(s)) as T];
    } catch {
      return [];
    }
  });
}
