import { eq } from "drizzle-orm";
import { getDb, kvGet, schema } from "@/lib/db";
import { checkCart } from "@/lib/guardrails/policy";
import { getMode, rawCallTool } from "@/lib/mcp/client";
import { isHighProtein } from "@/lib/nutrition/delivery";
import { getProfile, getToday, isoDate } from "@/lib/state";
import { REVIEW_KEY, simulateOrders } from "@/lib/agent/cart";
import type { CartReview, TraceEvent } from "@/lib/agent/events";
import type { Check } from "@/lib/guardrails/policy";
import { extractCart } from "@/lib/agent/gateway";

/**
 * The ONLY code path that can reach place_food_order. It is never registered as an agent tool.
 * Gates: fresh guardrail re-check → (real mode) typed CONFIRM → idempotency lock → place once.
 */
export type PlaceResult =
  | { ok: true; orderId: string; simulated: boolean; duplicate: boolean; traces: TraceEvent[] }
  | { ok: false; error: string; needsConfirmText?: boolean; traces: TraceEvent[] };

function gateTrace(tool: string, args: Record<string, unknown>, startedAt: number, summary: string, checks: Check[], status: TraceEvent["status"] = "ok"): TraceEvent {
  return { id: crypto.randomUUID(), tool, args, actor: "order-gate", status, mode: getMode(), startedAt, latencyMs: Date.now() - startedAt, summary, verdict: { allowed: status !== "blocked", checks } };
}

export async function placeOrder(reviewId: string, confirmText: string | undefined): Promise<PlaceResult> {
  const traces: TraceEvent[] = [];
  const review = kvGet<CartReview>(REVIEW_KEY);
  const profile = getProfile();
  const today = getToday();
  if (!review || review.id !== reviewId || !profile || !today) return { ok: false, error: "This cart has changed — please review it again.", traces };

  const simulated = simulateOrders();
  if (!simulated && confirmText !== "CONFIRM") return { ok: false, error: "Type CONFIRM to place a real order.", needsConfirmText: true, traces };

  // Idempotency lock: one review id can only ever produce one order.
  const db = getDb();
  const lockKey = `review:${review.id}`;
  const existing = db.select().from(schema.orderLocks).where(eq(schema.orderLocks.lockKey, lockKey)).get();
  if (existing?.orderId) {
    traces.push(gateTrace("place_food_order", { reviewId: review.id }, Date.now(), `duplicate submit ignored, returning existing order ${existing.orderId}`, [{ id: "idempotency", label: "Idempotency lock: one order per reviewed cart", passed: false }], "blocked"));
    return { ok: true, orderId: existing.orderId, simulated, duplicate: true, traces };
  }
  if (existing) return { ok: false, error: "This order is already being placed — please wait.", traces };
  try {
    db.insert(schema.orderLocks).values({ lockKey, orderId: null, createdAt: new Date().toISOString() }).run();
  } catch {
    return { ok: false, error: "This order is already being placed — please wait.", traces };
  }

  try {
    // Re-validate against the live cart (never trust the cached review alone).
    const cartArgs = { addressId: kvGet<{ id: string }>("swiggy:address")?.id ?? "", restaurantName: review.restaurantName };
    const t0 = Date.now();
    const fresh = extractCart((await rawCallTool("get_food_cart", cartArgs)).data);
    const toPay = fresh?.pricing?.to_pay ?? review.pricing.toPay;
    const verdict = checkCart(
      {
        restaurantIds: [fresh?.restaurant?.id ?? review.restaurantId],
        items: (fresh?.items ?? []).map((i) => ({ menu_item_id: i.menu_item_id, name: i.name, quantity: i.quantity, isVeg: review.items.find((r) => r.menu_item_id === i.menu_item_id)?.isVeg })),
        toPay,
        couponCode: fresh?.offers?.coupon_applied ?? null,
        couponDiscount: fresh?.offers?.coupon_discount ?? 0,
      },
      { spendCap: today.state.spendCap, diet: profile.dietType, allergies: profile.allergies, allowedItemIds: new Set(review.items.map((i) => i.menu_item_id)), maxQuantityPerItem: 2 },
    );
    traces.push(gateTrace("get_food_cart", cartArgs, t0, `final re-check · to pay ₹${toPay}`, verdict.checks, verdict.allowed ? "ok" : "blocked"));
    if (!verdict.allowed) {
      db.delete(schema.orderLocks).where(eq(schema.orderLocks.lockKey, lockKey)).run();
      return { ok: false, error: `Guardrail blocked the order: ${verdict.reason}`, traces };
    }
    const gateChecks: Check[] = [
      { id: "human", label: "User tapped Place order on the confirm screen", passed: true },
      { id: "confirm_text", label: simulated ? "Simulation mode (DEMO_SIMULATE_ORDER=true)" : "User typed CONFIRM", passed: true },
      { id: "idempotency", label: "Idempotency lock acquired", passed: true },
    ];
    const t1 = Date.now();

    let orderId: string;
    let status = "CONFIRMED";
    if (simulated) {
      orderId = `MM-${Date.now().toString(36).toUpperCase()}`;
      if (getMode() === "mock") await rawCallTool("flush_food_cart", {}).catch(() => undefined);
      traces.push(gateTrace("place_food_order", { addressId: cartArgs.addressId, paymentMethod: "Cash" }, t1, `SIMULATED: not sent to Swiggy · ${orderId}`, gateChecks));
    } else {
      const addressId = kvGet<{ id: string }>("swiggy:address")?.id;
      if (!addressId) throw new Error("No delivery address resolved");
      const res = await rawCallTool("place_food_order", { addressId, paymentMethod: "Cash" }, { timeoutMs: 30_000 });
      orderId = String(res.data.orderId ?? "");
      status = String(res.data.status ?? "CONFIRMED");
      if (!orderId) throw new Error("Swiggy did not return an order id");
      traces.push(gateTrace("place_food_order", { addressId, paymentMethod: "Cash" }, t1, `REAL order ${orderId} · ${status}`, gateChecks));
    }

    db.update(schema.orderLocks).set({ orderId }).where(eq(schema.orderLocks.lockKey, lockKey)).run();
    db.insert(schema.orders).values({
      id: orderId,
      date: isoDate(),
      createdAt: new Date().toISOString(),
      restaurantName: review.restaurantName,
      items: review.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price })),
      itemTotal: review.pricing.itemTotal,
      discount: review.pricing.discount,
      toPay,
      proteinG: review.macros.protein,
      kcal: review.macros.kcal,
      couponCode: review.coupon?.code ?? null,
      healthy: isHighProtein(review.macros),
      simulated,
      status,
      etaMinutes: review.etaMinutes,
    }).run();
    return { ok: true, orderId, simulated, duplicate: false, traces };
  } catch (e) {
    // Keep the lock on unknown outcomes for real orders (place_food_order is NOT idempotent) — check get_food_orders before retrying.
    if (simulated) db.delete(schema.orderLocks).where(eq(schema.orderLocks.lockKey, lockKey)).run();
    return { ok: false, error: e instanceof Error ? e.message : "Order failed", traces };
  }
}
