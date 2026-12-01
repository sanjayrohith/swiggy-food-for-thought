import type { StreamEvent } from "@/lib/agent/events";
import { BlockedError } from "@/lib/agent/gateway";
import { NeedsAuthError, getMode } from "@/lib/mcp/client";

/** Run an agent job and stream its events to the browser as NDJSON. */
export function ndjson(job: (emit: (e: StreamEvent) => void) => Promise<void>): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: StreamEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        await job(emit);
      } catch (e) {
        const live = getMode() === "live";
        const message = e instanceof NeedsAuthError ? e.message : e instanceof BlockedError ? e.message : e instanceof Error ? e.message : "Something went wrong";
        emit({ type: "error", message, canFallback: live });
      } finally {
        emit({ type: "done" });
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

export function jsonError(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}
