import { checkToolCall, type CallLedger, type KnownItem, type PolicyContext, type Verdict } from "@/lib/guardrails/policy";
import { getMode, rawCallTool, type RawCall } from "@/lib/mcp/client";
import type { FoodToolName } from "@/lib/mcp/tools";
import type { Actor, StreamEvent, TraceEvent } from "./events";

export class BlockedError extends Error {
  constructor(readonly verdict: Verdict, readonly tool: string) {
    super(`Guardrail blocked ${tool}: ${verdict.reason ?? "policy"}`);
    this.name = "BlockedError";
  }
}

export interface MutableKnowledge {
  items: Map<string, KnownItem & { deliveryTimeMinutes?: number; rating?: number; distanceKm?: number; restaurant_name?: string }>;
  coupons: Map<string, { code: string; title: string; description: string }>;
  applicable: Set<string>;
}

export function newKnowledge(): MutableKnowledge {
  return { items: new Map(), coupons: new Map(), applicable: new Set() };
}

/**
 * Every MCP call goes through here: guardrail verdict → trace "running" → call → trace result.
 * Agent-actor calls are checked against the allowlist + policy; orchestrator calls are read-only setup.
 */
export class ToolGateway {
  constructor(
    private readonly emit: (e: StreamEvent) => void,
    private readonly ctx: () => PolicyContext,
    private readonly ledger: CallLedger,
    readonly knowledge: MutableKnowledge,
  ) {}

  async call(actor: Actor, name: FoodToolName, args: Record<string, unknown>): Promise<RawCall> {
    const mode = getMode();
    const id = crypto.randomUUID();
    const verdict: Verdict =
      actor === "agent"
        ? checkToolCall(name, args, this.ctx(), this.ledger)
        : { allowed: true, checks: [{ id: "orchestrator", label: actor === "order-gate" ? "Human-confirmed order gate" : "Deterministic orchestrator step", passed: true }] };
    const base: TraceEvent = { id, tool: name, args, actor, status: "running", mode, startedAt: Date.now(), verdict };

    if (!verdict.allowed) {
      this.emit({ type: "trace", event: { ...base, status: "blocked", latencyMs: 0, summary: verdict.reason } });
      throw new BlockedError(verdict, name);
    }
    this.emit({ type: "trace", event: base });
    try {
      const res = await rawCallTool(name, args, { mode });
      this.learn(name, res.data);
      this.emit({ type: "trace", event: { ...base, status: "ok", latencyMs: res.latencyMs, summary: summarize(name, res) } });
      return res;
    } catch (e) {
      this.emit({ type: "trace", event: { ...base, status: "error", latencyMs: Date.now() - base.startedAt, summary: e instanceof Error ? e.message : String(e) } });
      throw e;
    }
  }

  private learn(name: FoodToolName, data: Record<string, unknown>): void {
    if (name === "search_menu" && Array.isArray(data.items)) {
      for (const raw of data.items as Record<string, unknown>[]) {
        const id = raw.menu_item_id ? String(raw.menu_item_id) : "";
        if (!id || raw.inStock === 0) continue;
        this.knowledge.items.set(id, {
          menu_item_id: id,
          name: String(raw.name),
          price: typeof raw.price === "number" ? raw.price : Number(raw.price ?? 0),
          isVeg: Boolean(raw.isVeg),
          restaurant_id: raw.restaurant_id ? String(raw.restaurant_id) : undefined,
          restaurant_name: raw.restaurant_name ? String(raw.restaurant_name) : undefined,
          description: raw.description ? String(raw.description) : undefined,
          rating: raw.rating != null ? Number(raw.rating) : undefined,
          deliveryTimeMinutes: raw.deliveryTimeMinutes != null ? Number(raw.deliveryTimeMinutes) : undefined,
          distanceKm: raw.distanceKm != null ? Number(raw.distanceKm) : undefined,
        });
      }
    }
    if (name === "get_restaurant_menu") {
      const r = (data.restaurant ?? {}) as Record<string, unknown>;
      const cats = Array.isArray(data.categories) ? (data.categories as Record<string, unknown>[]) : [];
      const flat = cats.flatMap((c) => (Array.isArray(c.items) ? (c.items as Record<string, unknown>[]) : Array.isArray(c.subcategories) ? (c.subcategories as Record<string, unknown>[]).flatMap((s) => (s.items as Record<string, unknown>[]) ?? []) : []));
      for (const it of flat) {
        if (it.inStock === 0) continue;
        this.knowledge.items.set(String(it.id), {
          menu_item_id: String(it.id), name: String(it.name), price: Number(it.price ?? 0), isVeg: Boolean(it.isVeg),
          restaurant_id: r.id ? String(r.id) : undefined, restaurant_name: r.name ? String(r.name) : undefined,
          description: it.description ? String(it.description) : undefined, rating: r.avgRating != null ? Number(r.avgRating) : undefined,
          deliveryTimeMinutes: r.deliveryTime != null ? Number(r.deliveryTime) : undefined,
        });
      }
    }
    if (name === "fetch_food_coupons" && Array.isArray(data.coupon_sections)) {
      for (const s of data.coupon_sections as { coupons?: Record<string, unknown>[] }[]) {
        for (const c of s.coupons ?? []) {
          if (!c.id) continue;
          const code = String(c.id);
          this.knowledge.coupons.set(code, { code, title: String(c.title ?? code), description: String(c.description ?? c.subtitle ?? "") });
          if (c.applicable) this.knowledge.applicable.add(code);
        }
      }
    }
  }
}

function summarize(name: FoodToolName, res: RawCall): string {
  const d = res.data;
  switch (name) {
    case "get_addresses": {
      const n = Array.isArray(d.addresses) ? d.addresses.length : 0;
      return `${n} saved address${n === 1 ? "" : "es"}; default resolved`;
    }
    case "search_menu": {
      const items = Array.isArray(d.items) ? (d.items as { name: string; price?: number }[]) : [];
      return items.length ? `${items.length} dishes · e.g. ${items.slice(0, 2).map((i) => `${i.name} ₹${i.price ?? "?"}`).join(", ")}` : "no dishes found";
    }
    case "search_restaurants": {
      const rs = Array.isArray(d.restaurants) ? (d.restaurants as { name: string; availabilityStatus?: string }[]) : [];
      return `${rs.length} restaurants (${rs.filter((r) => r.availabilityStatus === "OPEN").length} open)`;
    }
    case "get_restaurant_menu": {
      const cats = Array.isArray(d.categories) ? d.categories.length : 0;
      return `${String((d.restaurant as { name?: string } | undefined)?.name ?? "menu")}: ${cats} categories`;
    }
    case "update_food_cart":
    case "get_food_cart": {
      const cart = extractCart(d);
      return cart ? `${cart.items?.length ?? 0} item(s) · to pay ₹${cart.pricing?.to_pay ?? "?"}${(cart.offers?.coupon_discount ?? 0) > 0 ? ` · coupon −₹${cart.offers?.coupon_discount}` : ""}` : res.summary;
    }
    case "fetch_food_coupons": {
      const sum = d.summary as { total_coupons?: number; applicable_coupons?: number } | undefined;
      return `${sum?.total_coupons ?? "?"} coupons, ${sum?.applicable_coupons ?? "?"} applicable (COD)`;
    }
    case "apply_food_coupon": {
      const inner = (d.data ?? d) as { offers?: { coupon_applied?: string; coupon_discount?: number }; pricing?: { to_pay?: number } };
      return `${inner.offers?.coupon_applied ?? "coupon"} → −₹${inner.offers?.coupon_discount ?? 0}, to pay ₹${inner.pricing?.to_pay ?? "?"}`;
    }
    default:
      return res.summary;
  }
}

import type { FoodCart } from "@/lib/mcp/tools";
/** Cart payloads are wrapped differently per tool (`data.data`, `data`, or root). */
export function extractCart(d: Record<string, unknown>): FoodCart | null {
  const candidates = [(d.data as Record<string, unknown> | undefined)?.data, d.data, d];
  for (const c of candidates) {
    if (c && typeof c === "object" && ("pricing" in c || "items" in c)) return c as FoodCart;
  }
  return null;
}
