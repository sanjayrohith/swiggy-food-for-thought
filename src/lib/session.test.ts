import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runSearch } from "@/lib/agent/search";
import { runBuildCart, simulateOrders } from "@/lib/agent/cart";
import type { CartReview, MealOption, StreamEvent } from "@/lib/agent/events";
import { getMode, setMode } from "@/lib/mcp/client";
import { placeOrder } from "@/lib/order/place";
import { seedDemoPersona } from "@/lib/seed";
import { currentSessionId, isValidSessionId, runInSession } from "@/lib/session";
import { getToday, isoDate, setMealStatus } from "@/lib/state";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

async function buy(pick: number): Promise<{ picked: MealOption; review: CartReview; orderId: string }> {
  let options: MealOption[] = [];
  let review: CartReview | null = null;
  const on = (e: StreamEvent) => {
    if (e.type === "options") options = e.options;
    if (e.type === "review") review = e.review;
  };
  await runSearch("something filling under 200", on);
  await runBuildCart(options[pick].menu_item_id, false, on);
  const r = review as CartReview | null;
  if (!r) throw new Error("no review");
  const placed = await placeOrder(r.id, undefined);
  if (!placed.ok) throw new Error(placed.error);
  return { picked: options[pick], review: r, orderId: placed.orderId };
}

describe("hosted visitor sessions", () => {
  beforeEach(() => {
    vi.stubEnv("MESSMATE_HOSTED", "true");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    for (const s of [A, B]) runInSession(s, seedDemoPersona);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("refuses to touch state without a visitor session", () => {
    expect(() => currentSessionId()).toThrow();
    expect(() => getToday()).toThrow();
  });

  it("keeps two simultaneous visitors' carts and orders apart", async () => {
    const [a, b] = await Promise.all([runInSession(A, () => buy(0)), runInSession(B, () => buy(1))]);
    expect(a.picked.menu_item_id).not.toBe(b.picked.menu_item_id);
    expect(a.review.items.map((i) => i.menu_item_id)).toEqual([a.picked.menu_item_id]);
    expect(b.review.items.map((i) => i.menu_item_id)).toEqual([b.picked.menu_item_id]);
    expect(runInSession(A, () => getToday()!.ordersToday.map((o) => o.id))).toEqual([a.orderId]);
    expect(runInSession(B, () => getToday()!.ordersToday.map((o) => o.id))).toEqual([b.orderId]);
  }, 30_000);

  it("one visitor's edits and reset leave the other alone", () => {
    const status = () => getToday()!.meals.find((m) => m.meal === "dinner")!.status;
    runInSession(B, () => setMealStatus(isoDate(), "dinner", "ate"));
    expect(runInSession(A, status)).toBe("skipped");
    runInSession(A, seedDemoPersona);
    expect(runInSession(B, status)).toBe("ate");
  });

  it("can never go live or place a real order, whatever the settings say", () => {
    vi.stubEnv("MCP_MODE", "live");
    vi.stubEnv("DEMO_SIMULATE_ORDER", "false");
    runInSession(A, () => {
      setMode("live");
      expect(getMode()).toBe("mock");
      expect(simulateOrders()).toBe(true);
    });
  });

  it("only accepts well-formed session ids", () => {
    expect(isValidSessionId(A)).toBe(true);
    expect(isValidSessionId("local")).toBe(false);
    expect(isValidSessionId("../x")).toBe(false);
  });
});
