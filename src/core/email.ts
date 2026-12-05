import { env } from "./env";

/** Sends through Resend (free tier, no card). Returns false if email isn't set up. */
export async function sendEmail(subject: string, html: string): Promise<boolean> {
  const key = env("RESEND_API_KEY");
  const to = env("ALERT_TO");
  const from = env("ALERT_FROM") || "Switchboard <onboarding@resend.dev>";
  if (!key || !to) {
    console.warn(`[switchboard] email not configured, skipped: ${subject}`);
    return false;
  }
  // ALERT_SUBJECT (optional) fixes the subject line for every email, e.g. so an inbox rule can
  // auto-forward them. The real topic then moves to a banner at the top of the email.
  const fixed = env("ALERT_SUBJECT");
  const body = fixed
    ? `<div style="font-family:system-ui,sans-serif;font-size:17px;font-weight:700;padding:10px 0;border-bottom:2px solid #111;margin-bottom:14px">${escapeHtml(subject)}</div>${html}`
    : html;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: to.split(",").map((s) => s.trim()), subject: fixed || subject, html: body }),
    });
    if (!res.ok) console.warn(`[switchboard] email failed ${res.status}: ${await res.text()}`);
    return res.ok;
  } catch (err) {
    console.warn(`[switchboard] email error: ${(err as Error).message}`);
    return false;
  }
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
