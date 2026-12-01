import { beginLiveAuth, setMode } from "@/lib/mcp/client";
import { appUrl } from "@/lib/mcp/oauth";

/** Start Swiggy OAuth (PKCE + DCR handled by the MCP SDK) and send the browser to Swiggy's consent page. */
export async function GET() {
  try {
    const url = await beginLiveAuth();
    if (!url) {
      setMode("live");
      return Response.redirect(`${appUrl()}/onboarding?swiggy=connected`, 302);
    }
    return Response.redirect(url, 302);
  } catch (e) {
    const msg = encodeURIComponent(e instanceof Error ? e.message.slice(0, 160) : "connect failed");
    return Response.redirect(`${appUrl()}/onboarding?swiggy=error&message=${msg}`, 302);
  }
}
