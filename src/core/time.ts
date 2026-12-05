/** Provider daily quotas reset at midnight UTC, so all day buckets are UTC. */
export function dayKey(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

export function lastDays(n: number) {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(dayKey(new Date(Date.now() - i * 86_400_000)));
  return out;
}

export function hourKey(ms = Date.now()) {
  return Math.floor(ms / 3_600_000);
}

export function minuteKey(ms = Date.now()) {
  return Math.floor(ms / 60_000);
}

export function secondsToUtcMidnight() {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.ceil((next - now.getTime()) / 1000);
}
