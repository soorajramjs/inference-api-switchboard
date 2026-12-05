import { createHash, timingSafeEqual } from "node:crypto";
import { DASH_COOKIE, dashToken } from "@/core/dashboard-auth";
import { env } from "@/core/env";

export async function POST(req: Request) {
  const form = await req.formData();
  const given = String(form.get("password") ?? "");
  const real = env("DASHBOARD_PASSWORD");
  const h = (s: string) => createHash("sha256").update(s).digest();
  const ok = !!real && timingSafeEqual(h(given), h(real));

  const headers = new Headers({ Location: ok ? "/dashboard" : "/dashboard?wrong=1" });
  if (ok)
    headers.append("Set-Cookie", `${DASH_COOKIE}=${dashToken()}; Path=/dashboard; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${process.env.VERCEL ? "; Secure" : ""}`);
  return new Response(null, { status: 303, headers });
}
