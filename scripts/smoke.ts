/* End-to-end backend smoke test in mock mode: npm run smoke */
import { seedDemoPersona } from "@/lib/seed";
import { getToday } from "@/lib/state";
import { runSearch } from "@/lib/agent/search";
import { runBuildCart } from "@/lib/agent/cart";
import { placeOrder } from "@/lib/order/place";
import os from "node:os";
import path from "node:path";
import type { CartReview, MealOption, StreamEvent } from "@/lib/agent/events";

async function main() {
  process.env.MESSMATE_DB ??= path.join(os.tmpdir(), "messmate-smoke.db"); // never touch the real demo DB
  process.env.MCP_MODE = "mock";
  delete process.env.ANTHROPIC_API_KEY;
  seedDemoPersona();
  const t = getToday()!;
  console.log("gap", t.state.proteinGap, "g · budget left ₹", t.state.budgetRemaining, "· nudge:", t.state.nudge);
  let options: MealOption[] = [];
  let review: CartReview | null = null;
  const log = (e: StreamEvent) => {
    if (e.type === "trace" && e.event.status !== "running") console.log(`  ${e.event.verdict.allowed ? "✅" : "⛔"} ${e.event.tool} ${e.event.latencyMs}ms — ${e.event.summary}`);
    if (e.type === "status") console.log("  ·", e.text);
    if (e.type === "error") console.log("  ERROR", e.message);
    if (e.type === "options") options = e.options;
    if (e.type === "review") review = e.review;
  };
  await runSearch(process.argv[2] ?? "something filling under 150, I skipped dinner", log);
  for (const o of options) console.log(`#${o.rank} ${o.name} @ ${o.restaurantName} ₹${o.price} ${o.macros.protein}g — ${o.why}`);
  await runBuildCart(options[0].menu_item_id, false, log);
  const r = review as CartReview | null;
  if (!r) throw new Error("no review");
  console.log("review", r.pricing, r.coupon, r.allowed, r.checks.map((c) => `${c.passed ? "✓" : "✗"} ${c.label}`).join(" | "));
  const p1 = await placeOrder(r.id, undefined);
  const p2 = await placeOrder(r.id, undefined);
  console.log("place #1", p1, "\nplace #2 (idempotent)", p2);
}
main().catch((e) => { console.error(e); process.exit(1); });
