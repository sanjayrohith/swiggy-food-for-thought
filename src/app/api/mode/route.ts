import { setMode, modeLabel } from "@/lib/mcp/client";
import { jsonError } from "@/lib/http/stream";
import { isHosted } from "@/lib/session";
import { withSession } from "@/lib/http/with-session";

export const POST = withSession(async (req: Request) => {
  const { mode } = (await req.json()) as { mode?: string };
  if (mode !== "live" && mode !== "mock") return jsonError("mode must be live or mock");
  if (mode === "live" && isHosted()) return jsonError("Live Swiggy is switched off on the hosted demo.", 403);
  setMode(mode);
  return Response.json({ mode, label: modeLabel(mode) });
});
