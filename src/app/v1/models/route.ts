import { appFromRequest } from "@/core/apps";
import { lanes } from "@/core/registry";
import { errorResponse } from "@/core/router";

/** Lists the lanes as "models", so OpenAI-style SDKs and tools can discover them. */
export async function GET(req: Request) {
  if (!appFromRequest(req)) return errorResponse(401, "Missing or unknown app key", "unauthorized");
  return Response.json({
    object: "list",
    data: Object.entries(lanes).map(([id, l]) => ({ id, object: "model", owned_by: "switchboard", description: l.description })),
  });
}
