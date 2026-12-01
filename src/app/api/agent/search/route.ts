import { runSearch } from "@/lib/agent/search";
import { jsonError, ndjson } from "@/lib/http/stream";

export async function POST(req: Request) {
  const { text } = (await req.json()) as { text?: string };
  const t = (text ?? "").trim().slice(0, 300);
  if (!t) return jsonError("Say what you're craving");
  return ndjson((emit) => runSearch(t, emit));
}
