"use client";

import { useEffect, useRef, useState } from "react";

const DIAGRAM = `flowchart TB
  UI["Next.js UI<br/>phone frame + live MCP Trace panel"]
  P["Menu parser<br/>Claude vision"]
  N[("Nutrition DB<br/>IFCT 2017 / INDB-based")]
  G["Gap calculator<br/>protein · kcal · ₹ left"]
  O["Agent orchestrator<br/>Claude tool use · 7 tools"]
  R{{"Policy / guardrail layer<br/>plain TypeScript, no LLM"}}
  M["MCP client<br/>@modelcontextprotocol/sdk<br/>Streamable HTTP + OAuth 2.1 PKCE"]
  S[["Swiggy Food MCP<br/>mcp.swiggy.com/food"]]
  K[["Mock MCP<br/>same tools + recorded fixtures"]]
  L["Order gate<br/>human tap · CONFIRM · re-check · idempotency lock"]
  DB[("SQLite via Drizzle<br/>profile · menu · meals · orders · tokens")]
  UI -- "menu photo / PDF" --> P --> N --> G --> UI
  UI -- "I'm hungry" --> O
  O -- "every tool call" --> R
  R -- "allowed" --> M
  R -. "blocked + reason" .-> UI
  M --> S
  M -. "mock mode" .-> K
  UI -- "Place order" --> L
  L -- "place_food_order (only path)" --> M
  G --- DB
  L --- DB
  classDef guard fill:#ecfdf5,stroke:#059669,color:#064e3b
  classDef swiggy fill:#fff7ed,stroke:#f97316,color:#7c2d12
  classDef ai fill:#f5f5f4,stroke:#57534e,color:#1c1917
  class R,L guard
  class S,K swiggy
  class O,P ai`;

export default function Architecture() {
  const ref = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    import("mermaid").then(async ({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, theme: "base", themeVariables: { fontFamily: "var(--font-geist-sans), system-ui", primaryColor: "#ffffff", primaryBorderColor: "#a8a29e", lineColor: "#78716c", fontSize: "15px" }, flowchart: { curve: "basis", padding: 12 } });
      try {
        const { svg } = await mermaid.render("arch", DIAGRAM);
        if (!cancelled && ref.current) ref.current.innerHTML = svg;
      } catch (e) {
        setErr(e instanceof Error ? e.message : "render failed");
      }
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-stone-500">Architecture</p>
        <h1 className="text-3xl font-medium text-stone-900">The LLM suggests. Policy code decides. You confirm.</h1>
        <p className="mt-1 max-w-3xl text-stone-600">Claude only gets 7 Swiggy Food tools (search, menu, cart, coupons). Each call passes a deterministic policy layer first. <span className="font-mono text-sm">place_food_order</span> sits behind a human-confirmed order gate the model can&apos;t reach.</p>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-white p-6">
        {err ? <pre className="text-xs text-red-700">{err}</pre> : <div ref={ref} className="flex min-h-[420px] items-center justify-center [&_svg]:max-w-full"><span className="text-sm text-stone-400">Rendering diagram…</span></div>}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {[
          ["Agent toolset", "search_restaurants, search_menu, get_restaurant_menu, update_food_cart, get_food_cart, fetch_food_coupons, apply_food_coupon"],
          ["Policy checks", "allowlist · schema · ≤12 calls · dedupe · single restaurant · intent · diet · allergies · budget ≤ min(remaining, ₹1000) · coupon really applied"],
          ["Two MCP modes", "LIVE: OAuth 2.1 + PKCE + Dynamic Client Registration against mcp.swiggy.com/food. MOCK: same tool names and schemas, replaying recorded responses."],
        ].map(([t, d]) => (
          <div key={t} className="rounded-2xl border bg-white p-4"><h3 className="text-sm font-medium">{t}</h3><p className="mt-1 text-sm text-stone-600">{d}</p></div>
        ))}
      </div>
    </div>
  );
}
