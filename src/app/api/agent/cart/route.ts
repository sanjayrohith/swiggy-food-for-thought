import { runBuildCart } from "@/lib/agent/cart";
import { jsonError, ndjson } from "@/lib/http/stream";
import { withSession } from "@/lib/http/with-session";

export const POST = withSession(async (req: Request) => {
  const { menuItemId, allowSwitch } = (await req.json()) as { menuItemId?: string; allowSwitch?: boolean };
  if (!menuItemId) return jsonError("menuItemId required");
  return ndjson((emit) => runBuildCart(String(menuItemId), Boolean(allowSwitch), emit));
});
