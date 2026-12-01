import { setMode, modeLabel } from "@/lib/mcp/client";
import { jsonError } from "@/lib/http/stream";

export async function POST(req: Request) {
  const { mode } = (await req.json()) as { mode?: string };
  if (mode !== "live" && mode !== "mock") return jsonError("mode must be live or mock");
  setMode(mode);
  return Response.json({ mode, label: modeLabel(mode) });
}
