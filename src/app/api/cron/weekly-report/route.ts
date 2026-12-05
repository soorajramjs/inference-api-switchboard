import { sendEmail } from "@/core/email";
import { env } from "@/core/env";
import { weeklyReport } from "@/core/report";

export const maxDuration = 60;

/**
 * Vercel Cron calls this every Saturday 02:30 UTC (8:00 AM IST), see vercel.json.
 * Vercel sends `Authorization: Bearer <CRON_SECRET>` automatically.
 * Add `?dry=1` to see the report in the browser without emailing it.
 */
export async function GET(req: Request) {
  const secret = env("CRON_SECRET");
  const url = new URL(req.url);
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("secret");
  if (!secret || given !== secret) return new Response("Unauthorized", { status: 401 });

  const report = await weeklyReport();
  if (url.searchParams.get("dry")) return new Response(report.html, { headers: { "content-type": "text/html; charset=utf-8" } });

  const sent = await sendEmail(report.subject, report.html);
  return Response.json({ sent, problems: report.problems });
}
