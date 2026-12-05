import { listApps } from "./apps";
import { LOG_KEY, LogEvent } from "./health";
import { k } from "./quota";
import { getProvider, isConfigured, lanes, models, poolOf, providers } from "./registry";
import { get, mget, readLog } from "./store";
import { dayKey, lastDays } from "./time";

export type ModelStats = {
  id: string;
  provider: string;
  providerName: string;
  model: string;
  configured: boolean;
  verified: boolean;
  limits: { rpm?: number; rpd?: number; tpm?: number; tpd?: number };
  pool: string;
  todayReq: number;       // calls answered by this model today
  poolTodayReq: number;   // calls against its quota pool today (shared pools count all models)
  poolTodayTok: number;
  weekReq: number;
  weekFail: number;
  peakDayShare: number;   // highest single-day use of its daily limit this week (0-1)
  paused: string | null;
};

export async function modelStats(days = 7): Promise<ModelStats[]> {
  const ds = lastDays(days);
  const today = dayKey();
  return Promise.all(
    models.map(async (m) => {
      const p = getProvider(m.provider)!;
      const pool = poolOf(m);
      const [reqs, fails, poolReqs, poolToks] = await Promise.all([
        mget(ds.map((d) => k.modelReq(m.id, d))),
        mget(ds.map((d) => k.dayFail(m.id, d))),
        mget(ds.map((d) => k.dayReq(pool, d))),
        mget(ds.map((d) => k.dayTok(pool, d))),
      ]);
      const share = ds.map((_, i) =>
        Math.max(m.limits.rpd ? poolReqs[i] / m.limits.rpd : 0, m.limits.tpd ? poolToks[i] / m.limits.tpd : 0),
      );
      return {
        id: m.id,
        provider: m.provider,
        providerName: p.name,
        model: m.model,
        configured: isConfigured(p),
        verified: !!m.verified,
        limits: m.limits,
        pool,
        todayReq: reqs[ds.indexOf(today)] ?? 0,
        poolTodayReq: poolReqs[0] ?? 0,
        poolTodayTok: poolToks[0] ?? 0,
        weekReq: reqs.reduce((a, b) => a + b, 0),
        weekFail: fails.reduce((a, b) => a + b, 0),
        peakDayShare: Math.max(0, ...share),
        paused: await get(`h:cool:${m.id}`),
      };
    }),
  );
}

export type ProjectStats = {
  name: string;
  dailyCap?: number;
  lastUsed: number | null;
  req: { today: number; week: number; month: number };
  tok: { today: number; week: number; month: number };
  busy: { today: number; week: number; month: number }; // calls that got the "busy" fallback
  daily: { day: string; req: number; tok: number }[]; // last 30 days, newest first
  byProvider: { provider: string; name: string; req: number }[]; // last 30 days
};

/** Per-project (per app key) usage over the last 30 days. */
export async function projectStats(): Promise<ProjectStats[]> {
  const ds = lastDays(30);
  const sum = (a: number[], n: number) => a.slice(0, n).reduce((x, y) => x + y, 0);
  const rows = await Promise.all(
    listApps().map(async (a) => {
      const [reqs, toks, busy, last, ...prov] = await Promise.all([
        mget(ds.map((d) => k.appReq(a.name, d))),
        mget(ds.map((d) => k.appTok(a.name, d))),
        mget(ds.map((d) => k.appBusy(a.name, d))),
        get(k.appLast(a.name)),
        ...providers.map((p) => mget(ds.map((d) => k.appProv(a.name, p.id, d)))),
      ]);
      const r = reqs as number[], t = toks as number[], b = busy as number[];
      return {
        name: a.name,
        dailyCap: a.dailyCap,
        lastUsed: last ? Number(last) : null,
        req: { today: r[0], week: sum(r, 7), month: sum(r, 30) },
        tok: { today: t[0], week: sum(t, 7), month: sum(t, 30) },
        busy: { today: b[0], week: sum(b, 7), month: sum(b, 30) },
        daily: ds.map((day, i) => ({ day, req: r[i], tok: t[i] })),
        byProvider: providers
          .map((p, i) => ({ provider: p.id, name: p.name, req: sum(prov[i] as number[], 30) }))
          .filter((x) => x.req > 0)
          .sort((x, y) => y.req - x.req),
      };
    }),
  );
  return rows.sort((x, y) => y.req.month - x.req.month);
}

/** Short form used by the weekly email. */
export async function appStats() {
  return (await projectStats()).map((p) => ({ name: p.name, weekReq: p.req.week, weekTok: p.tok.week }));
}

export async function laneOutages(days = 7) {
  const ds = lastDays(days);
  const names = Object.keys(lanes);
  const counts = await Promise.all(names.map((l) => mget(ds.map((d) => `x:d:${d}:${l}`))));
  return names.map((l, i) => ({ lane: l, week: counts[i].reduce((a, b) => a + b, 0), today: counts[i][0] }));
}

export function recentEvents(n = 60) {
  return readLog<LogEvent>(LOG_KEY, n);
}
