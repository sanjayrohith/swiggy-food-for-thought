import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { kvGet, kvSet } from "@/lib/db";
import { DEFAULT_MAX_TOOL_CALLS, allergenMatches, dietAllows, newLedger, type DietType, type PolicyContext } from "@/lib/guardrails/policy";
import { toolInputShapes, type AgentToolName } from "@/lib/mcp/tools";
import { estimateDeliveryMacros, isHighProtein } from "@/lib/nutrition/delivery";
import { estimateAllIn, optionScore, wantsFillingFrom } from "@/lib/nutrition/gap";
import { getToday } from "@/lib/state";
import type { GapSummary, MealOption, StreamEvent } from "./events";
import { BlockedError, ToolGateway, newKnowledge, type MutableKnowledge } from "./gateway";
import { claude, claudeModel, effortParams, hasClaude, parseJsonLoose, textOf } from "./llm";

export interface AgentSession {
  createdAt: number;
  request: string;
  addressId: string;
  addressLine: string;
  gap: GapSummary;
  diet: DietType;
  allergies: string[];
  options: MealOption[];
  knownItems: [string, MealOption][];
}

export const SESSION_KEY = "agent:session";

export function parseBudget(text: string): number | null {
  const m = text.match(/(?:under|below|within|less than|max|upto|up to|budget(?: of)?|for)\s*(?:rs\.?|₹|inr)?\s*(\d{2,4})/i) ?? text.match(/(?:rs\.?|₹)\s*(\d{2,4})/i);
  return m ? Number(m[1]) : null;
}

export async function resolveAddress(gw: ToolGateway): Promise<{ id: string; line: string }> {
  const cached = kvGet<{ id: string; line: string; mode: string }>("swiggy:address");
  const res = await gw.call("orchestrator", "get_addresses", {});
  const addresses = (res.data.addresses as { id: string; addressLine: string }[] | undefined) ?? [];
  const defId = (res.data.resolution as { defaultAddressId?: string } | undefined)?.defaultAddressId;
  const chosen = addresses.find((a) => a.id === cached?.id) ?? addresses.find((a) => a.id === defId) ?? addresses[0];
  if (!chosen) throw new Error("No saved Swiggy address. Add your hostel address in the Swiggy app first.");
  kvSet("swiggy:address", { id: chosen.id, line: chosen.addressLine, mode: res.mode });
  return { id: chosen.id, line: chosen.addressLine };
}

const QUERIES: Record<DietType, string[]> = {
  nonveg: ["grilled chicken", "egg", "paneer", "sprouts"],
  egg: ["egg", "paneer", "sprouts", "soya"],
  veg: ["paneer", "soya", "sprouts", "chilla"],
};

function rankCandidates(k: MutableKnowledge, ctx: { budget: number; diet: DietType; allergies: string[]; proteinGap: number; wantsFilling: boolean }, whyById?: Map<string, string>): MealOption[] {
  const scored = [...k.items.values()]
    .filter((it) => it.price != null && estimateAllIn(it.price) <= ctx.budget && it.restaurant_id)
    .filter((it) => dietAllows(it, ctx.diet).ok && allergenMatches(it, ctx.allergies).length === 0)
    .map((it) => {
      const macros = estimateDeliveryMacros(it.name, it.description);
      const price = it.price ?? 0;
      const etaMinutes = it.deliveryTimeMinutes ?? 30;
      return { it, macros, price, etaMinutes, s: optionScore({ protein: macros.protein, kcal: macros.kcal, price, etaMinutes, rating: it.rating }, ctx.proteinGap, ctx.wantsFilling) };
    })
    .filter((x) => x.macros.protein >= 10)
    .sort((a, b) => b.s - a.s);

  // Prefer LLM picks (if grounded) at the top, then fill; keep restaurants distinct.
  const ordered = whyById ? [...scored.filter((x) => whyById.has(x.it.menu_item_id)), ...scored.filter((x) => !whyById.has(x.it.menu_item_id))] : scored;
  const out: MealOption[] = [];
  const usedRestaurants = new Set<string>();
  // Pass 1: distinct restaurants. Pass 2: allow a second dish from the same place if we still have < 3.
  const picked = new Set<string>();
  const passes = [...ordered.filter((x) => !usedRestaurants.has(x.it.restaurant_id!) && (usedRestaurants.add(x.it.restaurant_id!), true)), ...ordered];
  for (const x of passes) {
    if (out.length >= 3) break;
    if (picked.has(x.it.menu_item_id)) continue;
    picked.add(x.it.menu_item_id);
    const covers = Math.min(100, Math.round((x.macros.protein / Math.max(ctx.proteinGap, 1)) * 100));
    out.push({
      menu_item_id: x.it.menu_item_id,
      name: x.it.name,
      description: x.it.description,
      restaurantId: x.it.restaurant_id!,
      restaurantName: x.it.restaurant_name ?? "Restaurant",
      price: x.price,
      etaMinutes: x.etaMinutes,
      distanceKm: x.it.distanceKm,
      rating: x.it.rating,
      isVeg: Boolean(x.it.isVeg),
      macros: { kcal: x.macros.kcal, protein: x.macros.protein, carbs: x.macros.carbs, fat: x.macros.fat },
      healthy: x.macros.healthy && isHighProtein(x.macros),
      proteinPerRupee: Math.round((x.macros.protein / Math.max(x.price, 1)) * 1000) / 10, // g per ₹100
      why: whyById?.get(x.it.menu_item_id) ?? `~${x.macros.protein} g protein closes ${covers}% of your gap${ctx.wantsFilling && x.macros.kcal >= 400 ? `, ~${x.macros.kcal} kcal so it's filling` : ""} — about ₹${estimateAllIn(x.price)} all-in.`,
      rank: out.length + 1,
    });
  }
  return out;
}

const SYSTEM = `You are MessMate, a meal copilot for Indian hostel students, using Swiggy Food MCP tools.
Goal: find delivery dishes that close the student's protein gap within budget and diet.
Rules:
- Only use the provided discovery tools. You cannot place orders or modify the cart in this phase.
- Prefer high protein per rupee, short ETA, good rating. Respect diet and allergies strictly.
- Use at most 4 tool calls. Use short dish-style queries (e.g. "grilled chicken", "paneer bowl", "egg bhurji").
- When done, reply with ONLY a JSON object: {"picks":[{"menu_item_id":"...","why":"<=18 words, mention protein and price"}], "message":"one friendly sentence"} with up to 3 picks from tool results. Never invent ids or prices.`;

const DISCOVERY_TOOLS: AgentToolName[] = ["search_menu", "search_restaurants", "get_restaurant_menu"];

function anthropicTools(): Anthropic.Tool[] {
  return DISCOVERY_TOOLS.map((name) => ({
    name,
    description:
      name === "search_menu"
        ? "Swiggy Food: search dishes across nearby restaurants. Returns items with menu_item_id, price, isVeg, restaurant_id."
        : name === "search_restaurants"
          ? "Swiggy Food: search restaurants by query. Only OPEN restaurants should be suggested."
          : "Swiggy Food: browse a restaurant's menu by restaurantId.",
    input_schema: schemaWithoutLocation(name),
  }));
}

/** The orchestrator injects addressId itself, so the model never sees or chooses location fields. */
function schemaWithoutLocation(name: AgentToolName): Anthropic.Tool["input_schema"] {
  const js = z.toJSONSchema(z.object(toolInputShapes[name] as z.ZodRawShape)) as { type: "object"; properties?: Record<string, unknown>; required?: string[] };
  for (const k of ["addressId", "latitude", "longitude"]) delete js.properties?.[k];
  if (js.required) js.required = js.required.filter((r) => !["addressId", "latitude", "longitude"].includes(r));
  return js as Anthropic.Tool["input_schema"];
}

async function claudePlanner(gw: ToolGateway, emit: (e: StreamEvent) => void, userText: string, ctx: { budget: number; diet: DietType; allergies: string[]; proteinGap: number; addressId: string }): Promise<Map<string, string> | null> {
  const messages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: `Student request: "${userText}"\nProtein gap today: ${ctx.proteinGap} g. Budget for this order: ₹${ctx.budget} (hard cap). Diet: ${ctx.diet}. Allergies: ${ctx.allergies.join(", ") || "none"}.`,
    },
  ];
  for (let turn = 0; turn < 6; turn++) {
    const resp = await claude().messages.create({ model: claudeModel(), max_tokens: 4000, system: SYSTEM, tools: anthropicTools(), messages, ...effortParams() });
    if (resp.stop_reason === "refusal") return null;
    const toolUses = resp.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (toolUses.length === 0) {
      const text = textOf(resp);
      const parsed = parseJsonLoose<{ picks?: { menu_item_id: string; why: string }[]; message?: string }>(text);
      if (parsed?.message) emit({ type: "assistant", text: parsed.message });
      const picks = new Map<string, string>();
      for (const p of parsed?.picks ?? []) if (gw.knowledge.items.has(String(p.menu_item_id))) picks.set(String(p.menu_item_id), String(p.why).slice(0, 140));
      return picks;
    }
    messages.push({ role: "assistant", content: resp.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const tu of toolUses) {
      const args = { ...(tu.input as Record<string, unknown>), addressId: ctx.addressId };
      try {
        const res = await gw.call("agent", tu.name as AgentToolName, args);
        results.push({ type: "tool_result", tool_use_id: tu.id, content: JSON.stringify(compact(tu.name, res.data)).slice(0, 6000) });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: e instanceof BlockedError ? `Blocked by MessMate guardrail: ${e.verdict.reason}` : e instanceof Error ? e.message : "tool failed" });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return null;
}

/** Trim tool payloads before handing them to the model. */
function compact(tool: string, d: Record<string, unknown>): unknown {
  if (tool === "search_menu" && Array.isArray(d.items)) {
    return { items: (d.items as Record<string, unknown>[]).slice(0, 10).map((i) => ({ menu_item_id: i.menu_item_id, name: i.name, price: i.price, isVeg: i.isVeg, restaurant_id: i.restaurant_id, restaurant_name: i.restaurant_name, rating: i.rating, inStock: i.inStock })) };
  }
  return d;
}

export async function runSearch(userText: string, emit: (e: StreamEvent) => void): Promise<void> {
  const today = getToday();
  if (!today) throw new Error("Finish onboarding first.");
  const { profile, state } = today;
  const asked = parseBudget(userText);
  const budget = Math.min(asked ?? state.spendCap, state.spendCap);
  const gap: GapSummary = { proteinGap: state.proteinGap, calorieGap: state.calorieGap, budgetRemaining: state.budgetRemaining, spendCap: state.spendCap, effectiveBudget: budget };
  emit({ type: "status", text: `Gap: ${gap.proteinGap} g protein · budget ₹${budget}${asked && asked > state.spendCap ? ` (capped from ₹${asked})` : ""}` });
  if (budget < 40) throw new Error(`Only ₹${budget} left in today's budget — not enough for a delivery order.`);

  const knowledge = newKnowledge();
  const ledger = newLedger();
  const ctx = (): PolicyContext => ({
    spendCap: budget, diet: profile.dietType, allergies: profile.allergies, maxToolCalls: DEFAULT_MAX_TOOL_CALLS, maxQuantityPerItem: 2,
    allowedItemIds: new Set(), cartRestaurantId: null, knownItems: knowledge.items, applicableCoupons: knowledge.applicable,
  });
  const gw = new ToolGateway(emit, ctx, ledger, knowledge);

  emit({ type: "status", text: "Resolving your delivery address…" });
  const address = await resolveAddress(gw);

  let picks: Map<string, string> | null = null;
  let planner: "claude" | "deterministic" = "deterministic";
  const rankCtx = { budget, diet: profile.dietType, allergies: profile.allergies, proteinGap: gap.proteinGap, wantsFilling: wantsFillingFrom(userText) };
  if (hasClaude()) {
    emit({ type: "status", text: `Claude (${claudeModel()}) is searching Swiggy…` });
    try {
      picks = await claudePlanner(gw, emit, userText, { ...rankCtx, addressId: address.id });
      if (picks) planner = "claude";
    } catch (e) {
      emit({ type: "status", text: `Claude unavailable (${e instanceof Error ? e.message.slice(0, 80) : "error"}) — using deterministic planner.` });
    }
  }
  if (rankCandidates(knowledge, rankCtx).length < 3) {
    if (planner === "deterministic") emit({ type: "status", text: "Searching Swiggy for high-protein dishes…" });
    for (const q of QUERIES[profile.dietType]) {
      if (rankCandidates(knowledge, rankCtx).length >= 3 && planner === "claude") break;
      try {
        await gw.call("agent", "search_menu", { query: q, addressId: address.id, ...(profile.dietType === "veg" ? { vegFilter: 1 } : {}) });
      } catch (e) {
        if (!(e instanceof BlockedError)) throw e;
      }
    }
  }

  const options = rankCandidates(knowledge, rankCtx, picks ?? undefined);
  if (options.length === 0) throw new Error(`Nothing on Swiggy fits ₹${budget} and your diet right now. Try a higher budget.`);
  const session: AgentSession = {
    createdAt: Date.now(), request: userText, addressId: address.id, addressLine: address.line, gap, diet: profile.dietType, allergies: profile.allergies, options,
    knownItems: options.map((o) => [o.menu_item_id, o]),
  };
  kvSet(SESSION_KEY, session);
  emit({ type: "options", options, gap, planner });
}
