import type Anthropic from "@anthropic-ai/sdk";
import { kvSet } from "@/lib/db";
import type { MealSlot } from "@/lib/db/schema";
import { claude, claudeModel, hasClaude, parseJsonLoose, textOf } from "@/lib/agent/llm";
import { lookupDish } from "@/lib/nutrition/mess";
import { DAYS } from "@/lib/state";
import { SAMPLE_MENU, type MenuEntry } from "@/lib/seed";

const MEAL_SET = new Set<MealSlot>(["breakfast", "lunch", "snacks", "dinner"]);

export function normalizeEntries(raw: unknown): MenuEntry[] {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { entries?: unknown })?.entries) ? (raw as { entries: unknown[] }).entries : [];
  const out: MenuEntry[] = [];
  for (const r of list as Record<string, unknown>[]) {
    const dayRaw = String(r.day ?? "").slice(0, 3).toLowerCase();
    const day = DAYS.find((d) => d.toLowerCase() === dayRaw);
    let meal = String(r.meal ?? "").toLowerCase();
    if (meal.startsWith("tiffin") || meal === "evening snacks" || meal === "snack") meal = "snacks";
    if (!day || !MEAL_SET.has(meal as MealSlot)) continue;
    const dishes = (Array.isArray(r.dishes) ? r.dishes : []).map((d) => String(d).trim()).filter(Boolean).slice(0, 12);
    out.push({ day, meal: meal as MealSlot, dishes });
  }
  return out;
}

const PARSE_PROMPT = `This is a photo or PDF of an Indian hostel mess weekly menu. Extract every dish.
Return ONLY JSON: {"entries":[{"day":"Mon","meal":"breakfast","dishes":["Idli","Sambar"]}]}
day ∈ Mon,Tue,Wed,Thu,Fri,Sat,Sun. meal ∈ breakfast,lunch,snacks,dinner (map "tiffin"/"evening" to snacks).
Use common dish names in Title Case, fix obvious OCR typos, one dish per array item.`;

export type ParseResult = { entries: MenuEntry[]; source: "claude-vision" | "sample"; warning?: string };

export async function parseMenuFile(bytes: Buffer, mime: string): Promise<ParseResult> {
  if (!hasClaude()) return { entries: SAMPLE_MENU.entries, source: "sample", warning: "No ANTHROPIC_API_KEY set — loaded the bundled sample menu instead of parsing your file." };
  const data = bytes.toString("base64");
  const block: Anthropic.ContentBlockParam =
    mime === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: (["image/png", "image/gif", "image/webp"].includes(mime) ? mime : "image/jpeg") as "image/jpeg" | "image/png" | "image/gif" | "image/webp", data } };
  const resp = await claude().messages.create(
    { model: claudeModel(), max_tokens: 8000, messages: [{ role: "user", content: [block, { type: "text", text: PARSE_PROMPT }] }] },
    { timeout: 90_000 },
  );
  if (resp.stop_reason === "refusal") throw new Error("Claude declined to parse this file.");
  const entries = normalizeEntries(parseJsonLoose<unknown>(textOf(resp)));
  if (entries.length === 0) throw new Error("Couldn't read a menu from that file — try a clearer photo.");
  return { entries, source: "claude-vision" };
}

/** Unknown dishes → one Claude call for rough per-serving macros, cached and flagged low confidence. */
export async function estimateUnknownDishes(entries: MenuEntry[]): Promise<string[]> {
  const unknown = Array.from(new Set(entries.flatMap((e) => e.dishes))).filter((d) => !lookupDish(d));
  if (unknown.length === 0 || !hasClaude()) return unknown;
  try {
    const resp = await claude().messages.create(
      {
        model: claudeModel(),
        max_tokens: 4000,
        messages: [{ role: "user", content: `Estimate per-serving nutrition for these Indian hostel mess dishes (typical mess portion). Return ONLY JSON {"<dish>":{"kcal":0,"protein":0,"carbs":0,"fat":0}}.\n${unknown.join("\n")}` }],
      },
      { timeout: 45_000 },
    );
    const est = parseJsonLoose<Record<string, { kcal: number; protein: number; carbs: number; fat: number }>>(textOf(resp)) ?? {};
    for (const [name, m] of Object.entries(est)) {
      if ([m.kcal, m.protein, m.carbs, m.fat].every((x) => typeof x === "number" && x >= 0 && x < 3000)) kvSet(`nutri:${name.toLowerCase()}`, m);
    }
  } catch {
    /* fall back to default low-confidence estimate */
  }
  return unknown;
}
