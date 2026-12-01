import { describe, expect, it } from "vitest";
import { allergenMatches, checkCart, checkToolCall, dietAllows, newLedger, type KnownItem, type PolicyContext } from "./policy";

const items = new Map<string, KnownItem>([
  ["c1", { menu_item_id: "c1", name: "Grilled Chicken Breast", price: 189, isVeg: false, restaurant_id: "r1" }],
  ["e1", { menu_item_id: "e1", name: "Egg Bhurji + 2 Chapati", price: 109, isVeg: false, restaurant_id: "r2" }],
  ["p1", { menu_item_id: "p1", name: "Paneer Tikka Bowl", price: 179, isVeg: true, restaurant_id: "r3" }],
  ["pb", { menu_item_id: "pb", name: "Peanut Butter Shake", price: 129, isVeg: true, restaurant_id: "r4", description: "peanut butter, banana, milk" }],
]);

function ctx(over: Partial<PolicyContext> = {}): PolicyContext {
  return {
    spendCap: 200,
    diet: "nonveg",
    allergies: [],
    maxToolCalls: 5,
    maxQuantityPerItem: 2,
    allowedItemIds: new Set(["c1"]),
    cartRestaurantId: null,
    knownItems: items,
    applicableCoupons: new Set(["GRILL60"]),
    ...over,
  };
}
const cartCall = (id: string, restaurantId = "r1", quantity = 1) => ({ restaurantId, addressId: "a1", cartItems: [{ menu_item_id: id, quantity }] });

describe("checkToolCall", () => {
  it("never lets the agent call place_food_order", () => {
    const v = checkToolCall("place_food_order", { addressId: "a1" }, ctx(), newLedger());
    expect(v.allowed).toBe(false);
    expect(v.checks[0].id).toBe("allowlist");
  });

  it("rejects unknown tools and bad arguments", () => {
    expect(checkToolCall("delete_address", {}, ctx(), newLedger()).allowed).toBe(false);
    const v = checkToolCall("search_menu", { query: "" }, ctx(), newLedger());
    expect(v.allowed).toBe(false);
    expect(v.checks.find((c) => c.id === "schema")?.passed).toBe(false);
  });

  it("allows a valid read-only search", () => {
    expect(checkToolCall("search_menu", { query: "paneer", addressId: "a1" }, ctx(), newLedger()).allowed).toBe(true);
  });

  it("enforces the per-request tool-call budget", () => {
    const ledger = newLedger();
    const c = ctx({ maxToolCalls: 2 });
    expect(checkToolCall("search_menu", { query: "a" }, c, ledger).allowed).toBe(true);
    expect(checkToolCall("search_menu", { query: "b" }, c, ledger).allowed).toBe(true);
    expect(checkToolCall("search_menu", { query: "c" }, c, ledger).allowed).toBe(false);
  });

  it("dedupes identical calls (key order does not matter)", () => {
    const ledger = newLedger();
    expect(checkToolCall("search_menu", { query: "egg", addressId: "a1" }, ctx(), ledger).allowed).toBe(true);
    const v = checkToolCall("search_menu", { addressId: "a1", query: "egg" }, ctx(), ledger);
    expect(v.allowed).toBe(false);
    expect(v.reason).toMatch(/repeated/i);
  });

  it("allows get_food_cart to repeat (state can change between reads)", () => {
    const ledger = newLedger();
    checkToolCall("get_food_cart", { addressId: "a1" }, ctx(), ledger);
    expect(checkToolCall("get_food_cart", { addressId: "a1" }, ctx(), ledger).allowed).toBe(true);
  });

  it("blocks cart items the user did not ask for (intent check)", () => {
    const v = checkToolCall("update_food_cart", cartCall("e1", "r2"), ctx(), newLedger());
    expect(v.allowed).toBe(false);
    expect(v.checks.find((c) => c.id === "intent")?.passed).toBe(false);
  });

  it("blocks any cart write during discovery (no picked items yet)", () => {
    expect(checkToolCall("update_food_cart", cartCall("c1"), ctx({ allowedItemIds: new Set() }), newLedger()).allowed).toBe(false);
  });

  it("allows the picked item", () => {
    expect(checkToolCall("update_food_cart", cartCall("c1"), ctx(), newLedger()).allowed).toBe(true);
  });

  it("warns/blocks a call that would empty a cart from another restaurant", () => {
    const blocked = checkToolCall("update_food_cart", cartCall("c1"), ctx({ cartRestaurantId: "r9" }), newLedger());
    expect(blocked.allowed).toBe(false);
    expect(blocked.checks.find((c) => c.id === "single_restaurant")?.detail).toMatch(/empty/);
    expect(checkToolCall("update_food_cart", cartCall("c1"), ctx({ cartRestaurantId: "r9", allowRestaurantSwitch: true }), newLedger()).allowed).toBe(true);
  });

  it("enforces quantity and budget pre-checks", () => {
    expect(checkToolCall("update_food_cart", cartCall("c1", "r1", 3), ctx(), newLedger()).allowed).toBe(false);
    expect(checkToolCall("update_food_cart", cartCall("c1", "r1", 2), ctx({ spendCap: 300 }), newLedger()).allowed).toBe(false); // 378 > 300
  });

  it("enforces diet on cart writes", () => {
    const v = checkToolCall("update_food_cart", cartCall("c1"), ctx({ diet: "veg" }), newLedger());
    expect(v.allowed).toBe(false);
    expect(v.checks.find((c) => c.id === "diet")?.passed).toBe(false);
  });

  it("enforces allergies on cart writes", () => {
    const v = checkToolCall("update_food_cart", cartCall("pb", "r4"), ctx({ allergies: ["peanut"], allowedItemIds: new Set(["pb"]) }), newLedger());
    expect(v.allowed).toBe(false);
    expect(v.checks.find((c) => c.id === "allergy")?.passed).toBe(false);
  });

  it("only applies coupons that fetch_food_coupons offered as applicable", () => {
    expect(checkToolCall("apply_food_coupon", { couponCode: "GRILL60", addressId: "a1" }, ctx(), newLedger()).allowed).toBe(true);
    expect(checkToolCall("apply_food_coupon", { couponCode: "FREE500", addressId: "a1" }, ctx(), newLedger()).allowed).toBe(false);
  });
});

describe("diet & allergen helpers", () => {
  it("classifies veg / egg / non-veg", () => {
    expect(dietAllows({ name: "Paneer Tikka Bowl", isVeg: true }, "veg").ok).toBe(true);
    expect(dietAllows({ name: "Egg Bhurji", isVeg: false }, "veg").ok).toBe(false);
    expect(dietAllows({ name: "Egg Bhurji", isVeg: false }, "egg").ok).toBe(true);
    expect(dietAllows({ name: "Chicken 65", isVeg: false }, "egg").ok).toBe(false);
    expect(dietAllows({ name: "Chicken 65", isVeg: false }, "nonveg").ok).toBe(true);
  });
  it("matches allergen families and free-text allergies", () => {
    expect(allergenMatches({ name: "Paneer Bhurji" }, ["dairy"])).toEqual(["dairy"]);
    expect(allergenMatches({ name: "Chicken Tikka Wrap" }, ["gluten"])).toEqual(["gluten"]);
    expect(allergenMatches({ name: "Mango Lassi" }, ["mango"])).toEqual(["mango"]);
    expect(allergenMatches({ name: "Grilled Chicken" }, ["peanut", "dairy"])).toEqual([]);
  });
});

describe("checkCart", () => {
  const base = { spendCap: 200, diet: "nonveg" as const, allergies: [], allowedItemIds: new Set(["c1"]), maxQuantityPerItem: 2 };
  const cart = { restaurantIds: ["r1"], items: [{ menu_item_id: "c1", name: "Grilled Chicken Breast", quantity: 1, isVeg: false }], toPay: 168, couponCode: "GRILL60", couponDiscount: 60 };

  it("passes a valid cart and always includes the human gate", () => {
    const v = checkCart(cart, base);
    expect(v.allowed).toBe(true);
    expect(v.checks.some((c) => c.id === "human_gate")).toBe(true);
  });
  it("blocks totals above today's remaining budget", () => {
    expect(checkCart({ ...cart, toPay: 240 }, base).allowed).toBe(false);
  });
  it("blocks totals above the ₹1000 Swiggy cap even with a big budget", () => {
    const v = checkCart({ ...cart, toPay: 1040 }, { ...base, spendCap: 5000 });
    expect(v.allowed).toBe(false);
    expect(v.checks.find((c) => c.id === "swiggy_cap")?.passed).toBe(false);
  });
  it("blocks multi-restaurant carts and unrequested items", () => {
    expect(checkCart({ ...cart, restaurantIds: ["r1", "r2"] }, base).allowed).toBe(false);
    expect(checkCart({ ...cart, items: [...cart.items, { menu_item_id: "x", name: "Coke", quantity: 1 }] }, base).allowed).toBe(false);
  });
  it("flags (but does not block) a coupon that shows ₹0 discount", () => {
    const v = checkCart({ ...cart, couponDiscount: 0 }, base);
    expect(v.allowed).toBe(true);
    const c = v.checks.find((x) => x.id === "coupon_real");
    expect(c?.passed).toBe(false);
    expect(c?.severity).toBe("warn");
  });
  it("blocks empty carts", () => {
    expect(checkCart({ ...cart, items: [] }, base).allowed).toBe(false);
  });
});
