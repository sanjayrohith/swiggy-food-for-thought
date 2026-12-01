import { z } from "zod";

/**
 * Input schemas for the Swiggy Food MCP tools MessMate uses, transcribed from
 * https://mcp.swiggy.com/builders/docs/reference/food/ (see docs/swiggy-mcp-notes.md).
 * The mock server registers these exact shapes so mock and live are interchangeable.
 */
const loc = {
  addressId: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
};

export const toolInputShapes = {
  get_addresses: {
    page: z.number().optional(),
    pageSize: z.number().optional(),
    explicitAddressId: z.string().optional(),
    selectedAddressId: z.string().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
  },
  search_restaurants: { query: z.string().min(1), ...loc, offset: z.number().optional() },
  search_menu: {
    query: z.string().min(1),
    ...loc,
    restaurantIdOfAddedItem: z.string().optional(),
    vegFilter: z.union([z.literal(0), z.literal(1)]).optional(),
    offset: z.number().optional(),
  },
  get_restaurant_menu: {
    restaurantId: z.string(),
    ...loc,
    page: z.number().optional(),
    pageSize: z.number().optional(),
  },
  update_food_cart: {
    restaurantId: z.string(),
    cartItems: z.array(z.object({ menu_item_id: z.string(), quantity: z.number().int().min(0) }).passthrough()),
    ...loc,
    restaurantName: z.string().optional(),
    cutleryOptIn: z.boolean().optional(),
  },
  get_food_cart: { addressId: z.string(), restaurantName: z.string().optional() },
  flush_food_cart: {},
  fetch_food_coupons: { restaurantId: z.string(), addressId: z.string(), couponCode: z.string().optional() },
  apply_food_coupon: { couponCode: z.string(), addressId: z.string(), cartId: z.string().optional() },
  place_food_order: {
    addressId: z.string(),
    paymentMethod: z.string().optional(),
    intentApp: z.string().optional(),
    generateUPIQR: z.boolean().optional(),
    noteToRestaurant: z.string().optional(),
  },
  track_food_order: { orderId: z.string().optional() },
  get_food_orders: { addressId: z.string(), activeOnly: z.boolean().optional(), orderCount: z.number().optional() },
} as const;

export type FoodToolName = keyof typeof toolInputShapes;
export type ToolArgs<T extends FoodToolName> = z.infer<z.ZodObject<(typeof toolInputShapes)[T]>>;

/** The ONLY tools the LLM may ever see. place_food_order is deliberately absent. */
export const AGENT_TOOLS = [
  "search_restaurants",
  "search_menu",
  "get_restaurant_menu",
  "update_food_cart",
  "get_food_cart",
  "fetch_food_coupons",
  "apply_food_coupon",
] as const satisfies readonly FoodToolName[];
export type AgentToolName = (typeof AGENT_TOOLS)[number];

export const READ_ONLY_TOOLS: readonly FoodToolName[] = [
  "get_addresses",
  "search_restaurants",
  "search_menu",
  "get_restaurant_menu",
  "get_food_cart",
  "fetch_food_coupons",
  "track_food_order",
  "get_food_orders",
];

export function isAgentTool(name: string): name is AgentToolName {
  return (AGENT_TOOLS as readonly string[]).includes(name);
}

export function validateArgs<T extends FoodToolName>(name: T, args: unknown): { ok: true; args: ToolArgs<T> } | { ok: false; error: string } {
  const parsed = z.object(toolInputShapes[name] as z.ZodRawShape).safeParse(args ?? {});
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  return { ok: true, args: parsed.data as unknown as ToolArgs<T> };
}

/* ---------- Output shapes (subset of documented fields) ---------- */

export interface MenuItemSummary {
  name: string;
  price?: number;
  isVeg?: boolean;
  menu_item_id?: string;
  inStock?: number;
  restaurant_id?: string;
  restaurant_name?: string;
  rating?: string | number;
  totalRatings?: string;
  isBestseller?: boolean;
  description?: string;
  /** MessMate enrichment (mock fixtures / recorded): ETA in minutes when known */
  deliveryTimeMinutes?: number;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  cuisines?: string[];
  avgRating?: number;
  totalRatings?: string;
  costForTwo?: number;
  areaName?: string;
  distanceKm?: number;
  deliveryTimeMinutes?: number;
  deliveryTimeRange?: string;
  veg?: boolean;
  offer?: string;
  availabilityStatus?: "OPEN" | "CLOSED" | "UNAVAILABLE";
}

export interface CartPricing {
  item_total: number;
  delivery_charge: number;
  delivery_charge_strikeoff?: number;
  taxes_and_charges: number;
  to_pay: number;
}

export interface CartItem {
  menu_item_id: string;
  name: string;
  quantity: number;
  is_veg?: boolean | string | number;
  subtotal: number;
  total: number;
  final_price: number;
  in_stock?: boolean;
}

export interface FoodCart {
  cart_id?: string;
  restaurant?: { id?: string; name?: string; area?: string; deliverySubtitle?: string } | null;
  items?: CartItem[];
  item_count?: number;
  pricing?: CartPricing;
  offers?: { coupon_applied?: string | null; coupon_discount?: number; free_delivery_applied?: boolean };
}

export interface Coupon {
  id?: string;
  applicable?: boolean;
  title?: string;
  subtitle?: string;
  description?: string;
}
