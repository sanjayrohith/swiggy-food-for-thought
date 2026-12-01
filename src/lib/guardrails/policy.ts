/**
 * Deterministic guardrail policy. Plain TypeScript, no LLM involved.
 * - checkToolCall(): runs BEFORE every agent tool call is executed.
 * - checkCart():     runs BEFORE the confirm screen and again before placing an order.
 * Unit tested in policy.test.ts.
 */
import { isAgentTool, validateArgs, type FoodToolName } from "@/lib/mcp/tools";

export type DietType = "veg" | "egg" | "nonveg";

export interface Check {
  id: string;
  label: string;
  passed: boolean;
  detail?: string;
  /** warnings don't block, but are shown */
  severity?: "block" | "warn";
}

export interface Verdict {
  allowed: boolean;
  checks: Check[];
  reason?: string;
}

export interface KnownItem {
  menu_item_id: string;
  name: string;
  price?: number;
  isVeg?: boolean;
  restaurant_id?: string;
  description?: string;
}

export interface PolicyContext {
  /** min(remaining daily budget, ₹1000) */
  spendCap: number;
  diet: DietType;
  allergies: string[];
  maxToolCalls: number;
  maxQuantityPerItem: number;
  /** items the user explicitly picked/asked for; undefined = discovery phase (no cart writes allowed) */
  allowedItemIds?: ReadonlySet<string>;
  /** restaurant of the existing cart, if any */
  cartRestaurantId?: string | null;
  /** allow a call that would empty an existing cart (only after explicit user confirmation) */
  allowRestaurantSwitch?: boolean;
  knownItems: ReadonlyMap<string, KnownItem>;
  /** coupon codes returned by fetch_food_coupons with applicable=true */
  applicableCoupons: ReadonlySet<string>;
}

export interface CallLedger {
  count: number;
  seen: Set<string>;
}

export const SWIGGY_CART_CAP = 1000;
export const DEFAULT_MAX_TOOL_CALLS = 12;

export function newLedger(): CallLedger {
  return { count: 0, seen: new Set() };
}

export function callKey(name: string, args: unknown): string {
  return `${name}:${stableStringify(args)}`;
}
function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${k}:${stableStringify(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

/* ---------------- diet & allergy ---------------- */

const MEAT = /\b(chicken|mutton|lamb|fish|prawn|shrimp|crab|beef|pork|keema|seer|meat)\b/i;
const EGG = /\begg(s)?\b|omelette|omelet|bhurji \(3 eggs\)/i;

export const ALLERGEN_KEYWORDS: Record<string, RegExp> = {
  peanut: /peanut|groundnut|nilakadalai/i,
  dairy: /paneer|curd|milk|lassi|yogurt|yoghurt|cheese|ghee|butter|cream|whey|thayir|chaas|buttermilk|raita|kheer|payasam/i,
  egg: /\begg|omelette|omelet|mayo/i,
  gluten: /wheat|chapati|chapathi|roti|phulka|parotta|paratha|wrap|bread|naan|maida|rava|semolina|oats/i,
  soy: /\bsoya?\b|tofu/i,
  shellfish: /prawn|shrimp|crab|lobster/i,
  fish: /\bfish|seer|meen\b/i,
  nuts: /cashew|almond|walnut|pista|nut\b/i,
  sesame: /sesame|til\b|gingelly/i,
};

export function allergenMatches(item: Pick<KnownItem, "name" | "description">, allergies: string[]): string[] {
  const text = `${item.name} ${item.description ?? ""}`;
  return allergies.filter((a) => {
    const key = a.trim().toLowerCase();
    if (!key) return false;
    const re = ALLERGEN_KEYWORDS[key] ?? new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    return re.test(text);
  });
}

export function dietAllows(item: Pick<KnownItem, "name" | "isVeg" | "description">, diet: DietType): { ok: boolean; why?: string } {
  if (diet === "nonveg") return { ok: true };
  const text = `${item.name} ${item.description ?? ""}`;
  const hasMeat = MEAT.test(item.name) || (item.isVeg === false && !EGG.test(text));
  const hasEgg = EGG.test(item.name);
  if (hasMeat) return { ok: false, why: `"${item.name}" is non-veg` };
  if (diet === "veg" && (hasEgg || item.isVeg === false)) return { ok: false, why: `"${item.name}" contains egg` };
  return { ok: true };
}

/* ---------------- tool-call policy ---------------- */

export function checkToolCall(name: string, args: unknown, ctx: PolicyContext, ledger: CallLedger): Verdict {
  const checks: Check[] = [];
  const push = (c: Check) => checks.push(c);

  // 1. allowlist: place_food_order (and anything else) never reachable by the agent
  const allowed = isAgentTool(name);
  push({ id: "allowlist", label: "Tool is on the agent allowlist", passed: allowed, detail: allowed ? undefined : `${name} is not available to the agent` });
  if (!allowed) return finish(checks);

  // 2. schema
  const v = validateArgs(name as FoodToolName, args);
  push({ id: "schema", label: "Arguments match the tool schema", passed: v.ok, detail: v.ok ? undefined : v.error });
  if (!v.ok) return finish(checks);
  const a = v.args as Record<string, unknown>;

  // 3. call budget
  const underBudget = ledger.count < ctx.maxToolCalls;
  push({ id: "call_budget", label: `Within ${ctx.maxToolCalls} tool calls per request`, passed: underBudget, detail: `call ${ledger.count + 1}/${ctx.maxToolCalls}` });

  // 4. dedupe
  const key = callKey(name, a);
  const fresh = !ledger.seen.has(key) || name === "get_food_cart";
  push({ id: "dedupe", label: "Not a repeated call", passed: fresh, detail: fresh ? undefined : "identical call already made in this request" });

  // 5. tool-specific
  if (name === "update_food_cart") {
    const rid = String(a.restaurantId);
    const items = (a.cartItems as { menu_item_id: string; quantity: number }[]) ?? [];

    const switching = Boolean(ctx.cartRestaurantId && ctx.cartRestaurantId !== rid);
    push({
      id: "single_restaurant",
      label: "Single restaurant per cart",
      passed: !switching || Boolean(ctx.allowRestaurantSwitch),
      detail: switching ? "this call would empty the existing cart from another restaurant" : undefined,
    });

    const allowedIds = ctx.allowedItemIds;
    const unrequested = items.filter((i) => i.quantity > 0 && !(allowedIds?.has(i.menu_item_id) ?? false));
    push({
      id: "intent",
      label: "Only items the user asked for",
      passed: unrequested.length === 0,
      detail: unrequested.length ? `not requested: ${unrequested.map((i) => ctx.knownItems.get(i.menu_item_id)?.name ?? i.menu_item_id).join(", ")}` : undefined,
    });

    const tooMany = items.filter((i) => i.quantity > ctx.maxQuantityPerItem);
    push({ id: "quantity", label: `Max ${ctx.maxQuantityPerItem} per item`, passed: tooMany.length === 0 });

    const dietBad = items.map((i) => ctx.knownItems.get(i.menu_item_id)).filter((k): k is KnownItem => Boolean(k)).map((k) => dietAllows(k, ctx.diet)).filter((r) => !r.ok);
    push({ id: "diet", label: `Matches diet (${ctx.diet})`, passed: dietBad.length === 0, detail: dietBad[0]?.why });

    const allergyHits = items.map((i) => ctx.knownItems.get(i.menu_item_id)).filter((k): k is KnownItem => Boolean(k)).flatMap((k) => allergenMatches(k, ctx.allergies).map((al) => `${k.name} → ${al}`));
    push({ id: "allergy", label: "No declared allergens", passed: allergyHits.length === 0, detail: allergyHits[0] });

    const est = items.reduce((s, i) => s + (ctx.knownItems.get(i.menu_item_id)?.price ?? 0) * i.quantity, 0);
    push({ id: "budget_precheck", label: `Item total ≤ ₹${ctx.spendCap}`, passed: est <= ctx.spendCap, detail: `≈ ₹${est}` });
  }

  if (name === "apply_food_coupon") {
    const code = String(a.couponCode);
    const ok = ctx.applicableCoupons.has(code);
    push({ id: "coupon_known", label: "Coupon came from fetch_food_coupons and is applicable", passed: ok, detail: ok ? undefined : `${code} was not offered as applicable` });
  }

  ledger.count += 1;
  ledger.seen.add(key);
  return finish(checks);
}

/* ---------------- cart policy ---------------- */

export interface CartForCheck {
  restaurantIds: string[];
  items: { menu_item_id: string; name: string; quantity: number; isVeg?: boolean; description?: string }[];
  toPay: number;
  couponCode?: string | null;
  couponDiscount?: number;
}

export function checkCart(cart: CartForCheck, ctx: Pick<PolicyContext, "spendCap" | "diet" | "allergies" | "allowedItemIds" | "maxQuantityPerItem">): Verdict {
  const checks: Check[] = [];
  checks.push({ id: "nonempty", label: "Cart has items", passed: cart.items.length > 0 });
  checks.push({ id: "swiggy_cap", label: `Total ≤ ₹${SWIGGY_CART_CAP} Swiggy cap`, passed: cart.toPay <= SWIGGY_CART_CAP, detail: `₹${cart.toPay}` });
  checks.push({ id: "budget", label: `Within today's budget (₹${ctx.spendCap} left)`, passed: cart.toPay <= ctx.spendCap, detail: `₹${cart.toPay} of ₹${ctx.spendCap}` });
  const uniq = new Set(cart.restaurantIds.filter(Boolean));
  checks.push({ id: "single_restaurant", label: "Single restaurant", passed: uniq.size <= 1 });
  const dietBad = cart.items.map((i) => dietAllows(i, ctx.diet)).filter((r) => !r.ok);
  checks.push({ id: "diet", label: `Matches diet (${ctx.diet})`, passed: dietBad.length === 0, detail: dietBad[0]?.why });
  const allergyHits = cart.items.flatMap((i) => allergenMatches(i, ctx.allergies).map((al) => `${i.name} → ${al}`));
  checks.push({ id: "allergy", label: ctx.allergies.length ? `Free of: ${ctx.allergies.join(", ")}` : "No allergies declared", passed: allergyHits.length === 0, detail: allergyHits[0] });
  const unrequested = cart.items.filter((i) => !(ctx.allowedItemIds?.has(i.menu_item_id) ?? false));
  checks.push({ id: "intent", label: "Only items you picked", passed: unrequested.length === 0, detail: unrequested.length ? `unexpected: ${unrequested.map((i) => i.name).join(", ")}` : undefined });
  const qtyOk = cart.items.every((i) => i.quantity <= ctx.maxQuantityPerItem);
  checks.push({ id: "quantity", label: `Max ${ctx.maxQuantityPerItem} per item`, passed: qtyOk });
  if (cart.couponCode) {
    const real = (cart.couponDiscount ?? 0) > 0;
    checks.push({ id: "coupon_real", label: "Coupon savings confirmed by cart", passed: real, severity: real ? "block" : "warn", detail: real ? `₹${cart.couponDiscount} off` : "coupon shown but discount is ₹0" });
  }
  checks.push({ id: "human_gate", label: "Order needs your explicit confirmation", passed: true });
  return finish(checks);
}

function finish(checks: Check[]): Verdict {
  const failed = checks.find((c) => !c.passed && c.severity !== "warn");
  return { allowed: !failed, checks, reason: failed ? `${failed.label}${failed.detail ? ` — ${failed.detail}` : ""}` : undefined };
}
