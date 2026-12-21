import { kvGet, kvSet } from "@/lib/db";
import { DEFAULT_MAX_TOOL_CALLS, checkCart, newLedger, type KnownItem, type PolicyContext } from "@/lib/guardrails/policy";
import type { FoodCart } from "@/lib/mcp/tools";
import { estimateDeliveryMacros } from "@/lib/nutrition/delivery";
import { isHosted } from "@/lib/session";
import { getProfile, getToday } from "@/lib/state";
import type { CartReview, StreamEvent } from "./events";
import { ToolGateway, extractCart, newKnowledge } from "./gateway";
import { SESSION_KEY, type AgentSession } from "./search";

export const REVIEW_KEY = "agent:review";

/** Parse "Flat ₹60 off" / "20% off up to ₹40" into an estimated saving for ranking coupons. */
export function estimateCouponSaving(title: string, description: string, itemTotal: number): number {
  const t = `${title} ${description}`;
  const flat = t.match(/flat\s*(?:rs\.?|₹)\s*(\d+)/i);
  if (flat) return Number(flat[1]);
  const pct = t.match(/(\d+)\s*%\s*off(?:\s*up\s*to\s*(?:rs\.?|₹)\s*(\d+))?/i);
  if (pct) return Math.min(Math.round((itemTotal * Number(pct[1])) / 100), pct[2] ? Number(pct[2]) : Infinity);
  if (/free delivery/i.test(t)) return 25;
  const any = t.match(/(?:rs\.?|₹)\s*(\d+)\s*off/i);
  return any ? Number(any[1]) : 0;
}

export function simulateOrders(): boolean {
  return isHosted() || process.env.DEMO_SIMULATE_ORDER !== "false";
}

export async function runBuildCart(menuItemId: string, allowSwitch: boolean, emit: (e: StreamEvent) => void): Promise<void> {
  const session = kvGet<AgentSession>(SESSION_KEY);
  const profile = getProfile();
  const today = getToday();
  if (!session || !profile || !today) throw new Error("Session expired — ask again from the chat.");
  const pick = session.options.find((o) => o.menu_item_id === menuItemId);
  if (!pick) throw new Error("That option is no longer available — please search again.");

  const knowledge = newKnowledge();
  for (const [id, o] of session.knownItems) {
    const k: KnownItem & { restaurant_name?: string } = { menu_item_id: id, name: o.name, price: o.price, isVeg: o.isVeg, restaurant_id: o.restaurantId, restaurant_name: o.restaurantName, description: o.description };
    knowledge.items.set(id, k);
  }
  const allowed = new Set([menuItemId]);
  let cartRestaurantId: string | null = null;
  const spendCap = Math.min(session.gap.effectiveBudget, today.state.spendCap);
  const ctx = (): PolicyContext => ({
    spendCap, diet: profile.dietType, allergies: profile.allergies, maxToolCalls: DEFAULT_MAX_TOOL_CALLS, maxQuantityPerItem: 2,
    allowedItemIds: allowed, cartRestaurantId, allowRestaurantSwitch: allowSwitch, knownItems: knowledge.items, applicableCoupons: knowledge.applicable,
  });
  const gw = new ToolGateway(emit, ctx, newLedger(), knowledge);
  const addressId = session.addressId;

  emit({ type: "status", text: "Checking your current Swiggy cart…" });
  const before = extractCart((await gw.call("agent", "get_food_cart", { addressId, restaurantName: pick.restaurantName })).data);
  if (before?.restaurant?.id && (before.items?.length ?? 0) > 0) {
    cartRestaurantId = before.restaurant.id;
    if (cartRestaurantId !== pick.restaurantId && !allowSwitch) {
      emit({ type: "confirm_switch", currentRestaurant: before.restaurant.name ?? "another restaurant", newRestaurant: pick.restaurantName });
      return;
    }
  }

  emit({ type: "status", text: `Adding ${pick.name} to the cart…` });
  await gw.call("agent", "update_food_cart", { restaurantId: pick.restaurantId, restaurantName: pick.restaurantName, addressId, cartItems: [{ menu_item_id: menuItemId, quantity: 1 }] });
  cartRestaurantId = pick.restaurantId;
  let cart = extractCart((await gw.call("agent", "get_food_cart", { addressId, restaurantName: pick.restaurantName })).data);

  emit({ type: "status", text: "Looking for the best coupon…" });
  await gw.call("agent", "fetch_food_coupons", { restaurantId: pick.restaurantId, addressId });
  const itemTotal = cart?.pricing?.item_total ?? pick.price;
  const best = [...knowledge.applicable]
    .map((code) => knowledge.coupons.get(code)!)
    .map((c) => ({ ...c, est: estimateCouponSaving(c.title, c.description, itemTotal) }))
    .sort((a, b) => b.est - a.est)[0];
  if (best && best.est > 0) {
    emit({ type: "status", text: `Applying ${best.code}…` });
    try {
      await gw.call("agent", "apply_food_coupon", { couponCode: best.code, addressId, ...(cart?.cart_id ? { cartId: cart.cart_id } : {}) });
      cart = extractCart((await gw.call("agent", "get_food_cart", { addressId, restaurantName: pick.restaurantName })).data);
    } catch {
      emit({ type: "status", text: "Coupon couldn't be applied — continuing without it." });
    }
  } else {
    emit({ type: "status", text: "No applicable COD coupon for this cart." });
  }

  const review = buildReview(cart, pick.restaurantId, pick.restaurantName, pick.etaMinutes, session, knowledge.coupons, spendCap, allowed);
  kvSet(REVIEW_KEY, review);
  emit({ type: "review", review });
}

export function buildReview(
  cart: FoodCart | null,
  restaurantId: string,
  restaurantName: string,
  etaMinutes: number,
  session: AgentSession,
  coupons: Map<string, { code: string; title: string }>,
  spendCap: number,
  allowed: ReadonlySet<string>,
): CartReview {
  const profile = getProfile()!;
  const optionById = new Map(session.knownItems);
  const items = (cart?.items ?? []).map((i) => {
    const opt = optionById.get(i.menu_item_id);
    const est = estimateDeliveryMacros(i.name, opt?.description, i.quantity);
    const isVeg = typeof i.is_veg === "boolean" ? i.is_veg : i.is_veg === "true" || i.is_veg === 1 || i.is_veg === "1" ? true : (opt?.isVeg ?? false);
    return { menu_item_id: i.menu_item_id, name: i.name, quantity: i.quantity, price: i.final_price ?? i.total, isVeg, macros: { kcal: est.kcal, protein: est.protein, carbs: est.carbs, fat: est.fat } };
  });
  const macros = items.reduce((a, i) => ({ kcal: a.kcal + i.macros.kcal, protein: a.protein + i.macros.protein, carbs: a.carbs + i.macros.carbs, fat: a.fat + i.macros.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  const p = cart?.pricing;
  const discount = cart?.offers?.coupon_discount ?? 0;
  const code = discount > 0 ? cart?.offers?.coupon_applied ?? null : null;
  const toPay = p?.to_pay ?? 0;
  const verdict = checkCart(
    {
      restaurantIds: [cart?.restaurant?.id ?? restaurantId],
      items: items.map((i) => ({ menu_item_id: i.menu_item_id, name: i.name, quantity: i.quantity, isVeg: i.isVeg, description: optionById.get(i.menu_item_id)?.description })),
      toPay,
      couponCode: cart?.offers?.coupon_applied ?? null,
      couponDiscount: discount,
    },
    { spendCap, diet: profile.dietType, allergies: profile.allergies, allowedItemIds: allowed, maxQuantityPerItem: 2 },
  );
  return {
    id: crypto.randomUUID(),
    restaurantId,
    restaurantName: cart?.restaurant?.name ?? restaurantName,
    deliveryPoint: profile.hostel && !profile.deliveryPoint.toLowerCase().includes(profile.hostel.toLowerCase()) ? `${profile.deliveryPoint}, ${profile.hostel}` : profile.deliveryPoint || profile.hostel,
    addressLine: session.addressLine,
    items,
    macros,
    pricing: { itemTotal: p?.item_total ?? 0, delivery: p?.delivery_charge ?? 0, taxes: p?.taxes_and_charges ?? 0, discount, toPay },
    coupon: code ? { code, title: coupons.get(code)?.title ?? code, savings: discount } : null,
    etaMinutes,
    checks: verdict.checks,
    allowed: verdict.allowed,
    paymentMethod: "Cash",
    simulate: simulateOrders(),
    createdAt: Date.now(),
  };
}
