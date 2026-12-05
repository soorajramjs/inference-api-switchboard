import { createHash } from "node:crypto";
import { env } from "./env";

export const DASH_COOKIE = "sb_dash";

/** The cookie holds a hash of the password, never the password itself. */
export function dashToken() {
  const pw = env("DASHBOARD_PASSWORD");
  return pw ? createHash("sha256").update(`switchboard:${pw}`).digest("hex") : "";
}
