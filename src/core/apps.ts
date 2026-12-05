import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "./env";

export type AppInfo = { name: string; dailyCap?: number };

/**
 * APP_KEYS lists the apps allowed to use the switchboard:
 *   APP_KEYS=copywriter:sb_xxx:1500,thala:sb_yyy
 * Format per entry: name:key[:dailyRequestCap]. Create entries with `npm run new-app-key <name>`.
 */
export function listApps(): (AppInfo & { key: string })[] {
  return env("APP_KEYS")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap((entry) => {
      const [name, key, cap] = entry.split(":");
      if (!name || !key) return [];
      return [{ name, key, dailyCap: cap ? Number(cap) : undefined }];
    });
}

const h = (s: string) => createHash("sha256").update(s).digest();

export function appFromRequest(req: Request): AppInfo | null {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const t = h(token);
  const match = listApps().find((a) => timingSafeEqual(h(a.key), t));
  return match ? { name: match.name, dailyCap: match.dailyCap } : null;
}
