import type { NextRequest } from "next/server";
import { kvGet } from "@/lib/db";
import { seedDemoPersona } from "@/lib/seed";
import { SESSION_COOKIE, isHosted, isValidSessionId, runInSession } from "@/lib/session";
import { isoDate } from "@/lib/state";

/** Give a first-time (or next-day) visitor a fresh demo, so every page works however they arrive. */
function ensureSeeded(): void {
  const seededAt = kvGet<string>("demo:seededAt");
  if (!seededAt || isoDate(new Date(seededAt)) !== isoDate()) seedDemoPersona();
}

/** Wrap every route handler that touches state. Local mode is a pass-through. */
export function withSession<A extends unknown[]>(handler: (req: NextRequest, ...rest: A) => Promise<Response>) {
  return async (req: NextRequest, ...rest: A): Promise<Response> => {
    if (!isHosted()) return handler(req, ...rest);
    const sid = req.cookies.get(SESSION_COOKIE)?.value;
    if (!isValidSessionId(sid)) return Response.json({ error: "This demo needs cookies. Please allow them and reload the page." }, { status: 400 });
    return runInSession(sid, () => {
      ensureSeeded();
      return handler(req, ...rest);
    });
  };
}
