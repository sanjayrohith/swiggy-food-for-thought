import { connection } from "next/server";
import { getMode, modeLabel } from "@/lib/mcp/client";
import { hasLiveTokens } from "@/lib/mcp/oauth";
import { claudeModel, hasClaude } from "@/lib/agent/llm";
import { simulateOrders } from "@/lib/agent/cart";
import { getProfile } from "@/lib/state";

export async function GET() {
  await connection();
  const mode = getMode();
  return Response.json({
    mode,
    label: modeLabel(mode),
    swiggyConnected: hasLiveTokens(),
    claude: hasClaude() ? claudeModel() : null,
    simulateOrders: simulateOrders(),
    onboarded: Boolean(getProfile()),
  });
}
