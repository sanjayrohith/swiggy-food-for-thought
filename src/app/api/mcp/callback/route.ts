import { isHosted } from "@/lib/session";
import { finishLiveAuth, setMode } from "@/lib/mcp/client";
import { appUrl, expectedState } from "@/lib/mcp/oauth";

export async function GET(req: Request) {
  if (isHosted()) return new Response("Connecting a Swiggy account is switched off on the hosted demo.", { status: 403 });
  const u = new URL(req.url);
  const code = u.searchParams.get("code");
  const state = u.searchParams.get("state");
  const err = u.searchParams.get("error");
  const back = (q: string) => Response.redirect(`${appUrl()}/onboarding?${q}`, 302);
  if (err) return back(`swiggy=error&message=${encodeURIComponent(err)}`);
  if (!code) return back("swiggy=error&message=missing%20code");
  const expected = expectedState();
  if (expected && state !== expected) return back("swiggy=error&message=state%20mismatch");
  try {
    await finishLiveAuth(code);
    setMode("live");
    return back("swiggy=connected");
  } catch (e) {
    return back(`swiggy=error&message=${encodeURIComponent(e instanceof Error ? e.message.slice(0, 160) : "token exchange failed")}`);
  }
}
