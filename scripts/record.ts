/**
 * npm run record — record REAL responses from read-only Swiggy Food MCP tools into fixtures/recorded/,
 * so MOCK mode replays real restaurants/dishes. Requires a connected Swiggy account
 * (run the app, click "Connect Swiggy" once; tokens live in data/messmate.db).
 *
 * Privacy: get_addresses is called only to resolve an addressId and is NEVER written to disk.
 */
import { config } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { getClient, readToolData } from "@/lib/mcp/client";
import { recordingKey } from "@/lib/mcp/mock-server";
import type { FoodToolName } from "@/lib/mcp/tools";
import { hasLiveTokens } from "@/lib/mcp/oauth";

config({ path: [".env.local", ".env"], quiet: true });

const OUT = path.join(process.cwd(), "fixtures", "recorded");
const MENU_QUERIES = ["grilled chicken", "egg", "paneer", "sprouts", "soya", "chilla", "protein shake", "egg bhurji", "curd rice"];
const VEG_QUERIES = ["paneer", "soya", "sprouts", "chilla"];

async function main() {
  if (!hasLiveTokens()) {
    console.error("No Swiggy tokens found. Start the app (npm run dev), open /onboarding and click “Connect Swiggy” first.");
    process.exit(1);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const client = await getClient("live");
  const { tools } = await client.listTools();
  console.log(`Connected. Live tools available to this account: ${tools.map((t) => t.name).join(", ")}`);

  const call = async (name: FoodToolName, args: Record<string, unknown>) => {
    const t0 = Date.now();
    const res = (await client.callTool({ name, arguments: args }, undefined, { timeout: 20_000 })) as CallToolResult;
    console.log(`  ${name} ${JSON.stringify({ ...args, addressId: args.addressId ? "<addr>" : undefined })} → ${Date.now() - t0} ms${res.isError ? " (error)" : ""}`);
    return res;
  };
  const save = (name: FoodToolName, args: Record<string, unknown>, res: CallToolResult) => {
    if (res.isError) return;
    fs.writeFileSync(path.join(OUT, `${recordingKey(name, args)}.json`), JSON.stringify(res, null, 2));
  };

  const addr = readToolData(await call("get_addresses", {}));
  const addresses = (addr.addresses as { id: string }[] | undefined) ?? [];
  const addressId = (addr.resolution as { defaultAddressId?: string } | undefined)?.defaultAddressId ?? addresses[0]?.id;
  if (!addressId) throw new Error("Your Swiggy account has no saved address — add your hostel address in the Swiggy app.");

  const restaurantIds = new Set<string>();
  for (const q of MENU_QUERIES) {
    const args = { query: q, addressId };
    const res = await call("search_menu", args);
    save("search_menu", args, res);
    const items = (res.structuredContent as { items?: { restaurant_id?: string }[] } | undefined)?.items ?? [];
    items.slice(0, 2).forEach((i) => i.restaurant_id && restaurantIds.add(i.restaurant_id));
    if (VEG_QUERIES.includes(q)) {
      const vargs = { query: q, addressId, vegFilter: 1 as const };
      save("search_menu", vargs, await call("search_menu", vargs));
    }
    await new Promise((r) => setTimeout(r, 400)); // be gentle with rate limits
  }
  for (const q of ["healthy", "grill", "south indian"]) {
    const args = { query: q, addressId };
    save("search_restaurants", args, await call("search_restaurants", args));
  }
  for (const restaurantId of [...restaurantIds].slice(0, 5)) {
    const args = { restaurantId, addressId };
    save("get_restaurant_menu", args, await call("get_restaurant_menu", args));
  }
  await client.close();
  console.log(`\nSaved ${fs.readdirSync(OUT).filter((f) => f.endsWith(".json")).length} recordings to fixtures/recorded/. Set MCP_MODE=mock to replay them.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
