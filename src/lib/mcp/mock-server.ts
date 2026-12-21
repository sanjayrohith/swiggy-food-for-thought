import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import fs from "node:fs";
import path from "node:path";
import fixturesJson from "../../../fixtures/mock-food.json";
import { toolInputShapes, type CartItem, type FoodCart, type FoodToolName } from "./tools";
import { currentSessionId, runInSession, sessionValue } from "@/lib/session";

/**
 * In-process mock of the Swiggy Food MCP server. Same tool names + input schemas as
 * the live server; outputs follow the documented structuredContent shapes.
 * If `npm run record` has produced fixtures/recorded/*.json, read-only calls replay them.
 */

interface FixtureItem {
  menu_item_id: string;
  name: string;
  price: number;
  isVeg: boolean;
  category: string;
  description: string;
  inStock: number;
  tags: string[];
  isBestseller?: boolean;
}
interface CouponRule { type: "flat" | "pct" | "delivery"; value?: number; max?: number; min: number }
interface FixtureCoupon { id: string; title: string; description: string; _rule: CouponRule }
interface FixtureRestaurant {
  id: string; name: string; areaName: string; cuisines: string[]; avgRating: number; totalRatings: string;
  costForTwo: number; distanceKm: number; deliveryTimeMinutes: number; deliveryTimeRange: string; veg: boolean;
  offer: string; availabilityStatus: "OPEN"; items: FixtureItem[]; coupons: FixtureCoupon[];
}
interface Fixtures { address: { id: string; addressLine: string; phoneNumber: string; addressCategory: string; addressTag: string }; restaurants: FixtureRestaurant[] }

const fixtures = fixturesJson as unknown as Fixtures;

interface MockCartState { restaurantId: string | null; lines: { menu_item_id: string; quantity: number }[]; coupon: string | null; cartSeq: number }
/** The mock server's cart belongs to the current visitor, like a real Swiggy cart belongs to an account. */
function cartState(): MockCartState {
  return sessionValue<MockCartState>("mock-cart", () => ({ restaurantId: null, lines: [], coupon: null, cartSeq: 1 }));
}
export function resetMockCart(): void {
  Object.assign(cartState(), { restaurantId: null, lines: [], coupon: null, cartSeq: 1 });
}

/* ---------- recorded replay ---------- */
const RECORDED_DIR = path.join(process.cwd(), "fixtures", "recorded");
export function recordingKey(tool: string, args: Record<string, unknown>): string {
  const stable = Object.keys(args).filter((k) => !["addressId", "latitude", "longitude"].includes(k)).sort().map((k) => `${k}=${String(args[k])}`).join("&");
  return `${tool}__${stable}`.replace(/[^a-zA-Z0-9_=&-]+/g, "_").slice(0, 150);
}
function recorded(tool: string, args: Record<string, unknown>): CallToolResult | null {
  try {
    const file = path.join(RECORDED_DIR, `${recordingKey(tool, args)}.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as CallToolResult;
  } catch {
    return null;
  }
}
export function hasRecordings(): boolean {
  try {
    return fs.readdirSync(RECORDED_DIR).some((f) => f.endsWith(".json"));
  } catch {
    return false;
  }
}

/* ---------- helpers ---------- */
function ok(data: Record<string, unknown>, summary: string): CallToolResult {
  return { content: [{ type: "text", text: summary }], structuredContent: data };
}
function fail(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }], structuredContent: { success: false, error: { message } } };
}
const findRestaurant = (id: string) => fixtures.restaurants.find((r) => r.id === id);

/** Every dish/restaurant the mock has ever returned (fixtures + recorded replays), so carts work on replayed data too. */
interface KnownItem { menu_item_id: string; name: string; price: number; isVeg: boolean; restaurantId: string }
interface KnownRestaurant { id: string; name: string; areaName: string; distanceKm: number; deliveryTimeRange: string; coupons: FixtureCoupon[] }
const DEFAULT_COUPONS: FixtureCoupon[] = [
  { id: "STUDENT40", title: "Flat ₹40 off", description: "On orders above ₹149", _rule: { type: "flat", value: 40, min: 149 } },
  { id: "WELCOME20", title: "20% off up to ₹30", description: "On orders above ₹99", _rule: { type: "pct", value: 20, max: 30, min: 99 } },
];
const knownItems = new Map<string, KnownItem>();
const knownRestaurants = new Map<string, KnownRestaurant>();
for (const r of fixtures.restaurants) {
  knownRestaurants.set(r.id, { id: r.id, name: r.name, areaName: r.areaName, distanceKm: r.distanceKm, deliveryTimeRange: r.deliveryTimeRange, coupons: r.coupons });
  for (const i of r.items) knownItems.set(i.menu_item_id, { menu_item_id: i.menu_item_id, name: i.name, price: i.price, isVeg: i.isVeg, restaurantId: r.id });
}
function learnFrom(result: CallToolResult): void {
  const sc = (result.structuredContent ?? {}) as Record<string, unknown>;
  const items = Array.isArray(sc.items) ? (sc.items as Record<string, unknown>[]) : [];
  for (const it of items) {
    const id = it.menu_item_id ? String(it.menu_item_id) : "";
    const rid = it.restaurant_id ? String(it.restaurant_id) : "";
    if (!id || !rid) continue;
    knownItems.set(id, { menu_item_id: id, name: String(it.name), price: Number(it.price ?? 0), isVeg: Boolean(it.isVeg), restaurantId: rid });
    if (!knownRestaurants.has(rid)) knownRestaurants.set(rid, { id: rid, name: String(it.restaurant_name ?? "Restaurant"), areaName: "", distanceKm: 2, deliveryTimeRange: "25-35 mins", coupons: DEFAULT_COUPONS });
  }
  const restaurant = sc.restaurant as Record<string, unknown> | undefined;
  const cats = Array.isArray(sc.categories) ? (sc.categories as Record<string, unknown>[]) : [];
  if (restaurant?.id) {
    const rid = String(restaurant.id);
    if (!knownRestaurants.has(rid)) knownRestaurants.set(rid, { id: rid, name: String(restaurant.name ?? "Restaurant"), areaName: String(restaurant.areaName ?? ""), distanceKm: 2, deliveryTimeRange: String(restaurant.slaString ?? "25-35 mins"), coupons: DEFAULT_COUPONS });
    const flat = cats.flatMap((c) => (Array.isArray(c.items) ? c.items : Array.isArray(c.subcategories) ? (c.subcategories as Record<string, unknown>[]).flatMap((x) => (x.items as Record<string, unknown>[]) ?? []) : []) as Record<string, unknown>[]);
    for (const it of flat) knownItems.set(String(it.id), { menu_item_id: String(it.id), name: String(it.name), price: Number(it.price ?? 0), isVeg: Boolean(it.isVeg), restaurantId: rid });
  }
  const rs = Array.isArray(sc.restaurants) ? (sc.restaurants as Record<string, unknown>[]) : [];
  for (const r of rs) {
    const rid = String(r.id);
    if (!knownRestaurants.has(rid)) knownRestaurants.set(rid, { id: rid, name: String(r.name), areaName: String(r.areaName ?? ""), distanceKm: Number(r.distanceKm ?? 2), deliveryTimeRange: String(r.deliveryTimeRange ?? "25-35 mins"), coupons: DEFAULT_COUPONS });
  }
}
function score(text: string, q: string): number {
  const words = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  const hayWords = text.toLowerCase().split(/[^a-z0-9]+/);
  return words.reduce((s, w) => s + (hayWords.some((h) => h === w || h === `${w}s` || (w.length > 3 && h.startsWith(w))) ? 1 : 0), 0) / Math.max(words.length, 1);
}

function couponDiscount(rule: CouponRule, itemTotal: number, delivery: number): number {
  if (itemTotal < rule.min) return 0;
  if (rule.type === "flat") return rule.value ?? 0;
  if (rule.type === "pct") return Math.min(Math.round((itemTotal * (rule.value ?? 0)) / 100), rule.max ?? Infinity);
  return delivery;
}

function buildCart(): FoodCart {
  const st = cartState();
  const r = st.restaurantId ? knownRestaurants.get(st.restaurantId) : undefined;
  if (!r || st.lines.length === 0) {
    return { cart_id: `cart_${st.cartSeq}`, restaurant: null, items: [], item_count: 0, pricing: { item_total: 0, delivery_charge: 0, taxes_and_charges: 0, to_pay: 0 }, offers: { coupon_applied: null, coupon_discount: 0 } };
  }
  const items: CartItem[] = st.lines.map((l) => {
    const it = knownItems.get(l.menu_item_id)!;
    const total = it.price * l.quantity;
    return { menu_item_id: it.menu_item_id, name: it.name, quantity: l.quantity, is_veg: it.isVeg, subtotal: total, total, final_price: total, in_stock: true };
  });
  const itemTotal = items.reduce((s, i) => s + i.total, 0);
  const delivery = r.distanceKm > 2 ? 35 : 25;
  const taxes = Math.round(itemTotal * 0.05 + 5);
  const coupon = st.coupon ? r.coupons.find((c) => c.id === st.coupon) : undefined;
  const discount = coupon ? couponDiscount(coupon._rule, itemTotal, delivery) : 0;
  return {
    cart_id: `cart_${st.cartSeq}`,
    restaurant: { id: r.id, name: r.name, area: r.areaName, deliverySubtitle: `${r.deliveryTimeRange} · ${r.distanceKm} km` },
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    pricing: { item_total: itemTotal, delivery_charge: delivery, taxes_and_charges: taxes, to_pay: Math.max(0, itemTotal + delivery + taxes - discount) },
    offers: { coupon_applied: coupon?.id ?? null, coupon_discount: discount, free_delivery_applied: coupon?._rule.type === "delivery" && discount > 0 },
  };
}

/* ---------- handlers (exported for direct unit use) ---------- */
export const mockHandlers: { [K in FoodToolName]?: (args: Record<string, unknown>) => CallToolResult } = {
  get_addresses: () =>
    ok(
      {
        addresses: [fixtures.address],
        pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1, hasMore: false },
        resolution: { defaultAddressId: fixtures.address.id, resolutionSource: "ranked_saved_address", needsUserClarification: false, candidateAddressIds: [fixtures.address.id] },
      },
      `Found 1 saved address: [${fixtures.address.addressTag}] ${fixtures.address.addressLine}`,
    ),

  search_restaurants: (a) => {
    const q = String(a.query);
    const hits = fixtures.restaurants
      .map((r) => ({ r, s: Math.max(score(`${r.name} ${r.cuisines.join(" ")}`, q), ...r.items.map((i) => score(`${i.name} ${i.tags.join(" ")}`, q))) }))
      .filter((x) => x.s > 0)
      .sort((x, y) => y.s - x.s);
    const restaurants = hits.map(({ r }) => {
      const { items: _i, coupons: _c, ...rest } = r;
      void _i; void _c;
      return { ...rest, imageUrl: "" };
    });
    return ok({ restaurants, dishes: [], nextOffset: restaurants.length, query: q, totalRestaurants: restaurants.length, hasMore: false }, `Found ${restaurants.length} restaurants for "${q}".`);
  },

  search_menu: (a) => {
    const q = String(a.query);
    const vegOnly = a.vegFilter === 1;
    const scope = a.restaurantIdOfAddedItem ? String(a.restaurantIdOfAddedItem) : null;
    const items = fixtures.restaurants
      .filter((r) => !scope || r.id === scope)
      .flatMap((r) => r.items.map((it) => ({ r, it, s: score(`${it.name} ${it.description} ${it.category} ${it.tags.join(" ")}`, q) })))
      .filter((x) => x.s >= 0.5 && (!vegOnly || x.it.isVeg))
      .sort((x, y) => y.s - x.s)
      .slice(0, 10)
      .map(({ r, it }) => ({
        name: it.name, price: it.price, isVeg: it.isVeg, menu_item_id: it.menu_item_id, inStock: it.inStock,
        restaurant_id: r.id, restaurant_name: r.name, rating: r.avgRating, totalRatings: r.totalRatings,
        isBestseller: Boolean(it.isBestseller), hasVariants: false, hasAddons: false, description: it.description,
        deliveryTimeMinutes: r.deliveryTimeMinutes, distanceKm: r.distanceKm,
      }));
    return ok({ items, query: q, totalItems: items.length, hasMore: false }, `Found ${items.length} dishes for "${q}".`);
  },

  get_restaurant_menu: (a) => {
    const r = findRestaurant(String(a.restaurantId));
    if (!r) return fail("Restaurant not found");
    const cats = Array.from(new Set(r.items.map((i) => i.category)));
    return ok(
      {
        restaurant: { id: r.id, name: r.name, city: "Coimbatore", areaName: r.areaName, cuisines: r.cuisines, avgRating: r.avgRating, isOpen: true, deliveryTime: r.deliveryTimeMinutes, slaString: r.deliveryTimeRange },
        categories: cats.map((c) => ({ title: c, items: r.items.filter((i) => i.category === c).map((i) => ({ id: i.menu_item_id, name: i.name, description: i.description, price: i.price, inStock: 1, isVeg: i.isVeg, isBestseller: Boolean(i.isBestseller) })) })),
        totalCategories: cats.length, page: 1, pageSize: 8, hasMore: false,
      },
      `${r.name}: ${cats.length} categories.`,
    );
  },

  update_food_cart: (a) => {
    const st = cartState();
    const rid = String(a.restaurantId);
    const r = knownRestaurants.get(rid);
    if (!r) return fail("Restaurant not found");
    if (st.restaurantId && st.restaurantId !== rid) {
      st.lines = [];
      st.coupon = null;
      st.cartSeq += 1;
    }
    st.restaurantId = rid;
    const lines = (a.cartItems as { menu_item_id: string; quantity: number }[]) ?? [];
    for (const l of lines) {
      if (knownItems.get(l.menu_item_id)?.restaurantId !== rid) return fail(`Item ${l.menu_item_id} is not on ${r.name}'s menu`);
    }
    st.lines = lines.filter((l) => l.quantity > 0).map((l) => ({ menu_item_id: l.menu_item_id, quantity: l.quantity }));
    const cart = buildCart();
    return ok({ data: cart, statusCode: 200, statusMessage: "OK" }, `Cart updated: ${cart.item_count} item(s) from ${r.name}.`);
  },

  get_food_cart: (a) => {
    const cart = buildCart();
    return ok({ data: cart, addressId: String(a.addressId), availablePaymentMethods: ["Cash"] }, `Cart has ${cart.item_count} item(s), to pay ₹${cart.pricing?.to_pay}.`);
  },

  flush_food_cart: () => {
    resetMockCart();
    return ok({ data: buildCart() }, "Cart cleared.");
  },

  fetch_food_coupons: (a) => {
    const r = knownRestaurants.get(String(a.restaurantId));
    if (!r) return fail("Restaurant not found");
    const cart = buildCart();
    const itemTotal = cart.restaurant?.id === r.id ? cart.pricing?.item_total ?? 0 : 0;
    const coupons = r.coupons.map((c) => ({ id: c.id, applicable: itemTotal >= c._rule.min, title: c.title, subtitle: c.description, description: c.description, ribbon_text: itemTotal >= c._rule.min ? "APPLICABLE" : `Add ₹${c._rule.min - itemTotal} more`, terms_and_conditions: null }));
    const applicable = coupons.filter((c) => c.applicable).length;
    return ok(
      { coupon_sections: [{ title: "Best coupons", type: "BEST", coupons }], summary: { total_coupons: coupons.length, applicable_coupons: applicable, sections_count: 1, filter_applied: "COD only" } },
      `${coupons.length} coupons, ${applicable} applicable.`,
    );
  },

  apply_food_coupon: (a) => {
    const st = cartState();
    const r = st.restaurantId ? knownRestaurants.get(st.restaurantId) : undefined;
    const c = r?.coupons.find((x) => x.id === String(a.couponCode));
    if (!r || !c) return fail("Coupon not valid for this cart");
    st.coupon = c.id;
    const cart = buildCart();
    return ok(
      { statusCode: 200, data: { cart_id: cart.cart_id, pricing: { item_total: cart.pricing?.item_total, delivery_fee: cart.pricing?.delivery_charge, taxes: cart.pricing?.taxes_and_charges, coupon_discount: cart.offers?.coupon_discount, to_pay: cart.pricing?.to_pay }, offers: cart.offers, item_count: cart.item_count } },
      `Applied ${c.id}: saved ₹${cart.offers?.coupon_discount}.`,
    );
  },

  place_food_order: () => {
    const cart = buildCart();
    if (!cart.items?.length) return fail("Cart is empty");
    const orderId = `MOCK${Date.now().toString().slice(-8)}`;
    resetMockCart();
    return ok({ orderId, status: "CONFIRMED", normalizedStatus: "success", totalAmount: cart.pricing?.to_pay, restaurantName: cart.restaurant?.name, estimatedDelivery: "25 mins" }, `Order ${orderId} placed (mock).`);
  },

  track_food_order: (a) =>
    ok({ orders: [{ orderId: String(a.orderId ?? "MOCK"), title: "Order confirmed", subtitle: "Restaurant is preparing your food", etaText: "22 mins", orderStatus: "CONFIRMED", progressPercentage: "20" }] }, "Order is being prepared."),

  get_food_orders: () => ok({ orders: [] }, "No past orders in mock mode."),
};

const REPLAYABLE = new Set<FoodToolName>(["search_restaurants", "search_menu", "get_restaurant_menu"]);

export function createMockServer(): McpServer {
  const sid = currentSessionId(); // one server per visitor; pin its handlers to them
  const server = new McpServer({ name: "swiggy-food-mock", version: "1.0.0" });
  for (const name of Object.keys(toolInputShapes) as FoodToolName[]) {
    const handler = mockHandlers[name];
    if (!handler) continue;
    server.registerTool(name, { description: `[mock] Swiggy Food ${name}`, inputSchema: toolInputShapes[name] }, async (args: Record<string, unknown>) => {
      await new Promise((r) => setTimeout(r, 180 + Math.random() * 320)); // realistic latency for the trace panel
      const replay = REPLAYABLE.has(name) ? recorded(name, args) : null;
      const result = replay ?? runInSession(sid, () => handler(args));
      learnFrom(result);
      return result;
    });
  }
  return server;
}
