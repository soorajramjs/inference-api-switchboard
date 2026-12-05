import { appFromRequest } from "@/core/apps";
import { ChatBody, errorResponse, routeChat } from "@/core/router";

export const maxDuration = 60;

/**
 * OpenAI-compatible chat endpoint. Apps call it from their SERVER code (never the browser),
 * with `model` set to a lane: fast | smart | long | json.
 * Optional header `x-switchboard-cache: <seconds>` reuses identical answers for that long.
 */
export async function POST(req: Request) {
  const app = appFromRequest(req);
  if (!app) return errorResponse(401, "Missing or unknown app key", "unauthorized");

  let body: ChatBody;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "Body must be JSON", "invalid_request");
  }

  const cacheTtl = Math.min(Math.max(Number(req.headers.get("x-switchboard-cache")) || 0, 0), 7 * 86_400);
  return routeChat(body, app, { cacheTtl });
}
