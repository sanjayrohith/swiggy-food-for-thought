import Anthropic from "@anthropic-ai/sdk";
import { isHosted, sessionValue } from "@/lib/session";

export function hasClaude(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY) && withinBudget();
}

/**
 * Public link only: cap Claude requests per visitor and per day so a stranger can't spend the key's credit.
 * Over the cap, hasClaude() turns false and the app falls back to the rule-based planner / sample menu.
 */
const limit = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const g = globalThis as unknown as { __mmClaudeDay?: { day: string; calls: number } };
function today(): { day: string; calls: number } {
  const day = new Date().toISOString().slice(0, 10);
  if (g.__mmClaudeDay?.day !== day) g.__mmClaudeDay = { day, calls: 0 };
  return g.__mmClaudeDay!;
}
const visitor = () => sessionValue("claude-usage", () => ({ calls: 0 }));
function withinBudget(): boolean {
  if (!isHosted()) return true;
  return visitor().calls < limit("CLAUDE_CALLS_PER_VISITOR", 30) && today().calls < limit("CLAUDE_CALLS_PER_DAY", 400);
}

/** The only way the app calls Claude, so every request is counted. */
export async function askClaude(params: Anthropic.MessageCreateParamsNonStreaming, options?: Anthropic.RequestOptions): Promise<Anthropic.Message> {
  if (!hasClaude()) throw new Error("Claude limit reached for this demo");
  visitor().calls += 1;
  today().calls += 1;
  return claude().messages.create(params, options);
}
export function claudeModel(): string {
  return process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
}

let client: Anthropic | null = null;
function claude(): Anthropic {
  if (!client) client = new Anthropic({ timeout: 60_000, maxRetries: 1 });
  return client;
}

/** Current-generation models take output_config.effort; older ones don't. Keep the demo snappy with low effort. */
export function effortParams(): { output_config?: { effort: "low" | "medium" } } {
  const m = claudeModel();
  return /(opus-5|sonnet-5|haiku-5|fable|opus-4-[678])/.test(m) ? { output_config: { effort: "low" } } : {};
}

export function textOf(msg: Anthropic.Message): string {
  return msg.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
}

/** Extract the first JSON object/array from model text (models may wrap it in prose or fences). */
export function parseJsonLoose<T>(text: string): T | null {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence ? fence[1] : text;
  const start = body.search(/[[{]/);
  if (start < 0) return null;
  for (let end = body.length; end > start; end--) {
    const ch = body[end - 1];
    if (ch !== "}" && ch !== "]") continue;
    try {
      return JSON.parse(body.slice(start, end)) as T;
    } catch {
      /* keep shrinking */
    }
  }
  return null;
}
