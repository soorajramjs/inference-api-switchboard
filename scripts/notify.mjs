// npm run notify -- "Topic" "Message text (plain, new lines allowed)"
// Sends one email through Resend using the same settings as the switchboard's alerts.
import { loadKeys } from "./lib.mjs";

const [topic, text = ""] = process.argv.slice(2);
if (!topic) {
  console.error('Usage: npm run notify -- "Topic" "Message"');
  process.exit(1);
}
const { keys } = loadKeys();
if (!keys.RESEND_API_KEY || !keys.ALERT_TO) {
  console.error("RESEND_API_KEY or ALERT_TO missing in the keys file");
  process.exit(1);
}
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5">
  <div style="font-size:17px;font-weight:700;padding:10px 0;border-bottom:2px solid #111;margin-bottom:14px">[Switchboard] ${esc(topic)}</div>
  ${esc(text).split("\n").map((l) => `<p style="margin:0 0 8px">${l || "&nbsp;"}</p>`).join("")}
</div>`;
const res = await fetch("https://api.resend.com/emails", {
  method: "POST",
  headers: { Authorization: `Bearer ${keys.RESEND_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    from: keys.ALERT_FROM || "Switchboard <onboarding@resend.dev>",
    to: keys.ALERT_TO.split(",").map((s) => s.trim()),
    subject: keys.ALERT_SUBJECT || `[Switchboard] ${topic}`,
    html,
  }),
});
console.log(res.ok ? "email sent" : `email failed: ${res.status} ${await res.text()}`);
