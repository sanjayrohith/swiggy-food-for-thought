import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, isHosted, isValidSessionId } from "@/lib/session";

/** Hosted only: hand each new visitor a private session id before the page makes its first API call. */
export function proxy(request: NextRequest) {
  if (!isHosted() || isValidSessionId(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const sid = crypto.randomUUID();
  request.cookies.set(SESSION_COOKIE, sid);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.headers.get("x-forwarded-proto") === "https",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}

export const config = { matcher: ["/((?!_next/|samples/|api/health|favicon.ico).*)"] };
