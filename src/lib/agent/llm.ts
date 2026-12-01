import Anthropic from "@anthropic-ai/sdk";

export function hasClaude(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}
export function claudeModel(): string {
  return process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
}

let client: Anthropic | null = null;
export function claude(): Anthropic {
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
