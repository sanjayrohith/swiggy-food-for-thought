# MessMate

**A meal copilot for hostel students that knows what the mess served today.** It tracks what you ate in the hostel mess, your protein goal and your daily food budget. When you're hungry, an agent uses the **Swiggy Food MCP** to find a high-protein dish within budget, builds the cart, applies the best coupon, and **stops at a human confirmation step**.

Hackathon prototype for Swiggy's *Food for Thought Challenge 2.0*. It is built for a reliable localhost demo, not for production.

Powered by Swiggy.

---

## Quick start (demo mode, no keys needed)

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open <http://localhost:3000/demo>. This resets the database and seeds the persona "Arjun", then click **Open Today**. Record at a 1440×900 browser window: the phone frame and the MCP Trace panel sit side by side.

| Command | What it does |
|---|---|
| `npm run dev` | Start the app on :3000 |
| `npm test` | Vitest: guardrail policy + nutrition gap maths + visitor isolation (35 tests) |
| `npm run smoke` | Headless end-to-end run in mock mode (search → cart → coupon → simulated order → idempotent re-submit), using a temp DB |
| `npm run record` | In live mode: record real read-only Swiggy responses into `fixtures/recorded/` |
| `npm run typecheck` / `npm run lint` | TypeScript strict / ESLint |

## Environment variables (`.env.local`)

| Var | Default | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | *(empty)* | Optional. With a key, Claude plans the Swiggy search (tool use) and parses menu photos (vision). Without one, a deterministic planner runs the same MCP calls and the bundled sample menu is used. |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Any Claude model id. |
| `MCP_MODE` | `mock` | `mock` = in-process MCP server, same tool names and schemas, replaying recorded fixtures. `live` = real `https://mcp.swiggy.com/food`. You can also switch at runtime (stored in SQLite). |
| `SWIGGY_MCP_FOOD_URL` | `https://mcp.swiggy.com/food` | Food MCP endpoint (staging: `https://mcp-staging.swiggy.com/food` once allowlisted). |
| `APP_URL` | `http://localhost:3000` | OAuth redirect becomes `${APP_URL}/api/mcp/callback`. |
| `DEMO_SIMULATE_ORDER` | `true` | Orders are simulated. A real order needs `false` **and** the user typing `CONFIRM`. |

The SQLite DB lives at `data/messmate.db`, created automatically and gitignored. OAuth tokens are stored server-side in its `kv` table, never in the browser.

## Swiggy OAuth on localhost (live mode)

Swiggy MCP uses **OAuth 2.1 + PKCE (S256)** with **Dynamic Client Registration**. The MCP TypeScript SDK handles discovery, registration and PKCE, and MessMate persists the state in SQLite (`src/lib/mcp/oauth.ts`).

1. Set `MCP_MODE=live` (or click **Connect Swiggy** on onboarding, which switches mode once connected).
2. **Connect Swiggy** → `/api/mcp/connect` → the SDK discovers `/.well-known/oauth-authorization-server`, registers a client, and redirects you to `https://mcp.swiggy.com/auth/authorize` (phone + OTP).
3. Swiggy redirects to `http://localhost:3000/api/mcp/callback?code=…&state=…`. MessMate checks `state`, exchanges the code for tokens, and stores them.
4. Your **default saved Swiggy address** is used for delivery (`get_addresses`). Add your hostel address in the Swiggy app first.

Notes:
- Swiggy's docs say `/auth/token` takes a **JSON** body, while the SDK sends form-encoded. `swiggyFetch` converts it.
- `http://localhost` redirects are allowed for local development. Swiggy MCP access is **invite-based in v1** (see `docs/swiggy-mcp-notes.md`), so if sign-in is refused, apply at mcp.swiggy.com/builders/access and keep demoing on recorded data.
- Verified while building: discovery + DCR + the PKCE authorize redirect work against the real server. The OTP sign-in and live tool calls need a real account and were **not** exercised.

### Recording fixtures

```bash
# after connecting once in the app
npm run record
```

This records `search_menu`, `search_restaurants` and `get_restaurant_menu` into `fixtures/recorded/`. In mock mode, those calls replay the real data (badge: **MOCK (recorded)**) and the mock cart, coupon and order tools work on top of it. `get_addresses` is used only to resolve an id and is **never written to disk**.

## Hosting a public demo link

The hosted build is meant for judges opening one link at the same time. It turns on when `MESSMATE_HOSTED=true` (Render's own `RENDER=true` also triggers it):

- **Private demo per visitor.** `src/proxy.ts` gives each browser an httpOnly session cookie. The database (in memory), mock cart and MCP client are all stored per session (`src/lib/session.ts`), seeded on first visit and re-seeded if the server restarts or the day changes.
- **No Swiggy account can be attached.** The mode is forced to mock, Connect Swiggy and its OAuth routes are refused, and orders are always simulated.
- **Claude is optional and capped.** With `ANTHROPIC_API_KEY` set, `CLAUDE_CALLS_PER_VISITOR` (30) and `CLAUDE_CALLS_PER_DAY` (400) limit spend. Over the cap the app falls back to the rule-based planner.

Deploy with the included `render.yaml` + `Dockerfile` (Render → New → Blueprint → pick this repo). Run **one instance only**: sessions live in that process's memory. To try it locally:

```bash
docker build -t messmate-demo . && docker run --rm -p 3100:3000 messmate-demo
```

## How it works

```
Next.js UI (phone frame + MCP Trace) ──► Agent orchestrator (Claude tool use, 3 discovery tools)
                                              │ every call
                                              ▼
                                   Policy / guardrail layer (plain TS)
                                              │ allowed
                                              ▼
                       MCP client (@modelcontextprotocol/sdk, Streamable HTTP, OAuth PKCE)
                                   ├─► Swiggy Food MCP (live)
                                   └─► in-process mock MCP + recorded fixtures
Confirm screen ──human tap (+CONFIRM)──► Order gate (re-check + idempotency lock) ──► place_food_order
```

The diagram is also rendered at `/architecture`.

- **Search phase**: `get_addresses` (orchestrator) → `search_menu` ×N (agent). With Claude, the model chooses queries and picks dishes by `menu_item_id`. MessMate grounds every pick against the actual tool results, so prices and ids can't be hallucinated, then estimates macros and ranks by protein per ₹, gap fit, ETA and rating.
- **Cart phase** (after the user picks): `get_food_cart` → `update_food_cart` → `get_food_cart` → `fetch_food_coupons` → `apply_food_coupon` (best estimated saving) → `get_food_cart`. Every call is checked by the policy layer.
- **Nutrition**: `data/mess-nutrition.json` has 68 South Indian mess dishes, per-serving, *approx., based on IFCT 2017 / INDB values*. If you drop an INDB CSV at `data/indb.csv` (columns `food_name, energy_kcal, protein_g, carb_g, fat_g`), it takes priority. Unknown dishes get a Claude estimate flagged **low confidence**. Delivery-dish macros are keyword estimates, always labelled "estimated".

## Safety: order confirmation design

This is the core differentiator, and it is visible in the UI.

1. **The LLM cannot order.** The agent's toolset is limited to `search_restaurants, search_menu, get_restaurant_menu, update_food_cart, get_food_cart, fetch_food_coupons, apply_food_coupon` (`AGENT_TOOLS` in `src/lib/mcp/tools.ts`). `place_food_order` is called from exactly one place, `src/lib/order/place.ts`, which is reachable only from the confirm screen's button.
2. **Deterministic policy layer** (`src/lib/guardrails/policy.ts`, unit tested) runs **before every agent tool call**: allowlist, schema, ≤12 calls per request, dedupe, single restaurant (warns before emptying a cart), intent (only items the user picked), diet, allergies, budget pre-check, and coupons must come from `fetch_food_coupons`. It also runs **before the confirm screen**: total ≤ min(remaining daily budget, ₹1000), single restaurant, diet, allergies, intent, quantity, and coupon actually applied (`coupon_discount > 0`).
3. **Human gate.** The confirm screen shows items, estimated macros, the price breakdown, coupon savings, ETA, the full address and a green guardrail checklist. Nothing is sent until the user taps **Place order**.
4. **Simulated by default.** `DEMO_SIMULATE_ORDER=true` creates a fake order id and a mock tracking timeline. A real order needs `DEMO_SIMULATE_ORDER=false` **and** typing `CONFIRM`, and it pays by COD (`paymentMethod: "Cash"`).
5. **Idempotency.** `place_food_order` is *not* idempotent, so each reviewed cart gets a lock row (`order_locks`). Double taps and retries return the first order. If a real placement fails with an unknown outcome, the lock is kept and you should check `get_food_orders` before retrying, as Swiggy's docs advise. The client also guards double taps.
6. **Fresh re-check.** Right before placing, the gate re-reads the live cart (`get_food_cart`) and re-runs the cart policy. The cached review is never trusted.
7. Every external call has a timeout (MCP 15 s, Claude 45–90 s). If live MCP fails mid-demo, the chat offers **Switch to recorded data** in one click.

## Differences from the original brief

These follow Swiggy's docs, which win where the two disagree. Details are in `docs/swiggy-mcp-notes.md`.

- `get_food_cart`, `fetch_food_coupons` and `apply_food_coupon` **require `addressId`**, so the orchestrator resolves it with `get_addresses` first. That call is read-only and is not one of the LLM's tools.
- The required attribution is **"Powered by Swiggy"**. The official guidelines also require Swiggy's square logo. Per the hackathon brief, MessMate uses text only and no Swiggy marks.
- Payment is no longer COD-only on Swiggy MCP (UPI and Swiggy Money were added in 2026). MessMate keeps COD to keep the confirmation simple.
- The UI uses shadcn/ui primitives (Button, Card, Input…) on Tailwind v4 and Next.js 16. Cache Components is disabled because every screen is per-user and dynamic.

## Project map

```
src/lib/mcp/          tools.ts (schemas + agent allowlist) · client.ts (live/mock, timeouts) · oauth.ts · mock-server.ts
src/lib/guardrails/   policy.ts (+ tests)
src/lib/agent/        search.ts (planner) · cart.ts (cart builder) · gateway.ts (guard → call → trace) · llm.ts
src/lib/order/        place.ts (the only place_food_order path)
src/lib/nutrition/    gap.ts (+ tests) · mess.ts · delivery.ts
src/app/              onboarding · menu · today · chat · confirm · order/[id] · summary · impact · architecture · demo · api/*
fixtures/             mock-food.json (synthetic) · recorded/ (from npm run record)
data/                 mess-nutrition.json · messmate.db (gitignored)
docs/                 swiggy-mcp-notes.md · DEMO_SCRIPT.md
```

All numbers on `/impact` are **simulated pilot data**.
