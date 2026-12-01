import type { Check } from "@/lib/guardrails/policy";
import type { Macros } from "@/lib/nutrition/gap";

export type Actor = "agent" | "orchestrator" | "order-gate";

export interface TraceEvent {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  actor: Actor;
  status: "running" | "ok" | "error" | "blocked";
  mode: "live" | "mock";
  startedAt: number;
  latencyMs?: number;
  summary?: string;
  verdict: { allowed: boolean; checks: Check[]; reason?: string };
}

export interface MealOption {
  menu_item_id: string;
  name: string;
  description?: string;
  restaurantId: string;
  restaurantName: string;
  price: number;
  etaMinutes: number;
  distanceKm?: number;
  rating?: number;
  isVeg: boolean;
  macros: Macros;
  healthy: boolean;
  /** grams of protein per ₹100 */
  proteinPerRupee: number;
  why: string;
  rank: number;
}

export interface CartReview {
  id: string;
  restaurantId: string;
  restaurantName: string;
  deliveryPoint: string;
  addressLine: string;
  items: { menu_item_id: string; name: string; quantity: number; price: number; isVeg: boolean; macros: Macros }[];
  macros: Macros;
  pricing: { itemTotal: number; delivery: number; taxes: number; discount: number; toPay: number };
  coupon: { code: string; title: string; savings: number } | null;
  etaMinutes: number;
  checks: Check[];
  allowed: boolean;
  paymentMethod: "Cash";
  simulate: boolean;
  createdAt: number;
}

export interface GapSummary {
  proteinGap: number;
  calorieGap: number;
  budgetRemaining: number;
  spendCap: number;
  effectiveBudget: number;
}

export type StreamEvent =
  | { type: "trace"; event: TraceEvent }
  | { type: "status"; text: string }
  | { type: "assistant"; text: string }
  | { type: "options"; options: MealOption[]; gap: GapSummary; planner: "claude" | "deterministic" }
  | { type: "review"; review: CartReview }
  | { type: "confirm_switch"; currentRestaurant: string; newRestaurant: string }
  | { type: "error"; message: string; canFallback: boolean }
  | { type: "done" };
