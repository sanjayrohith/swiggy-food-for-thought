import { runSearch } from "@/lib/agent/search";
import { jsonError, ndjson } from "@/lib/http/stream";
import { withSession } from "@/lib/http/with-session";

export const POST = withSession(async (req: Request) => {
  const { text } = (await req.json()) as { text?: string };
  const t = (text ?? "").trim().slice(0, 300);
  if (!t) return jsonError("Say what you're craving");
  return ndjson((emit) => runSearch(t, emit));
});
