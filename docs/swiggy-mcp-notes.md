# Swiggy MCP — builder notes (read 2026-11-30)

Sources (all under https://mcp.swiggy.com/builders/): `llms.txt`, `docs/start/authenticate.md`,
`docs/reference/protocol.md`, `docs/reference/food/*.md`, `docs/build/recipes/order-food.md`,
`docs/build/connect-with-mcp-sdk.md`, `docs/operate/access.md`, `docs/operate/rate-limits.md`,
`docs/operate/brand-guidelines.md`. Paraphrased; re-check the live docs before shipping.

## Endpoint & transport
- Food server: `POST https://mcp.swiggy.com/food` (also `/im`, `/dineout`, `/scenes`).
- Streamable HTTP, JSON-RPC 2.0, **stateless JSON mode** (no `Mcp-Session-Id`, plain JSON responses, no notifications).
- Every request carries `Authorization: Bearer <token>`.
- Staging (after access approval): `mcp-staging.swiggy.com/{server}`, seeded data, no real orders.
- `tools/list` returns only the tools the signed-in user may use — read the live list.
- Results: read `structuredContent` (fall back to the JSON envelope `{success, data, message}` in the first `content` block). Failures: `isError: true` or `{success:false, error:{message}}`.
- JSON-RPC errors: -32001 auth, -32003 forbidden, -32000 too many requests (honor `Retry-After`), -32603 internal.

## Auth (OAuth 2.1 + PKCE S256)
- Discovery: `/.well-known/oauth-authorization-server` (RFC 8414), `/.well-known/oauth-protected-resource` (RFC 9728).
- Dynamic Client Registration: `POST /auth/register` (RFC 7591) — the MCP SDK does this automatically. No client id to apply for.
- `GET /auth/authorize` (phone + OTP consent UI), `POST /auth/token` (**JSON body**, not form-encoded), `POST /auth/logout`.
- Scope: `mcp:tools` (also `mcp:resources`, `mcp:prompts`). Scopes are server-level, not read/write.
- Access token 5 days; refresh rotates the refresh token; auth code 120 s single use. `invalid_grant` ⇒ re-authorize.
- Redirect URIs: HTTPS, exact match; **`http://localhost` is allowed for local development**.
- **Access is invite-based in v1** (`operate/access.md`): build on localhost, record a video, apply at /builders/access. Until allowlisted, live OAuth may be refused — this is why MessMate has a mock mode.

## Food tools (20)
Discover: `get_addresses`, `create_address`, `delete_address`, `search_restaurants`, `search_menu`, `get_restaurant_menu`
Cart: `update_food_cart`, `get_food_cart`, `flush_food_cart`, `fetch_food_coupons`, `apply_food_coupon`
Payment: `get_payment_options`, `check_payment_status`, `confirm_order`
Order: `place_food_order` · Track: `track_food_order`, `get_food_orders`, `get_food_order_details`, `get_food_delivery_status` · Support: `report_error`

### Schemas used by MessMate
| Tool | Required | Optional | Key output (`structuredContent.data`) |
|---|---|---|---|
| get_addresses | – | page, pageSize(≤10), explicitAddressId, selectedAddressId, latitude, longitude | `addresses[] {id, addressLine, phoneNumber, addressCategory, addressTag}`, `resolution.defaultAddressId` |
| search_restaurants | query | addressId, latitude, longitude, offset | `restaurants[] {id, name, cuisines, avgRating, distanceKm, deliveryTimeMinutes, availabilityStatus, ...}`, `dishes[]` |
| search_menu | query | addressId, latitude, longitude, restaurantIdOfAddedItem, vegFilter (0/1), offset | `items[] {name, price, isVeg, menu_item_id, inStock, restaurant_id, restaurant_name, rating, ...}`, `hasMore`, `nextOffset` |
| get_restaurant_menu | restaurantId | addressId, latitude, longitude, page, pageSize(≤8) | `restaurant {...}`, `categories[] {title, items[] | subcategories[]}` |
| update_food_cart | restaurantId, cartItems | addressId, latitude, longitude, restaurantName, cutleryOptIn | `data.data {cart_id, restaurant, items[], pricing {item_total, delivery_charge, taxes_and_charges, to_pay}, offers}` |
| get_food_cart | **addressId** | restaurantName | same cart shape + `availablePaymentMethods` |
| fetch_food_coupons | restaurantId, **addressId** | couponCode | `coupon_sections[].coupons[] {id (= code), applicable, title, description}`, `summary` (filtered to COD) |
| apply_food_coupon | couponCode, **addressId** | cartId | `data.data.pricing.to_pay`, `offers {coupon_applied, coupon_discount}` |
| place_food_order | **addressId** | paymentMethod ("Cash" = COD), intentApp, generateUPIQR, noteToRestaurant | `orderId, status, totalAmount, estimatedDelivery` |
| track_food_order | – | orderId | `orders[] {orderId, orderStatus, etaText}` |
| get_food_orders | addressId | activeOnly, orderCount(≤15) | `orders[]` |

`cartItems` element (from the order-food recipe): `{ menu_item_id, quantity }` (+ `variants`/`variantsV2`/`addons` for customised items).

## Constraints (enforced in `src/lib/guardrails/policy.ts`)
- **₹1000 hard cap** on Builders Club Food orders (`to_pay > 1000` ⇒ reject).
- **One restaurant per cart**; switching restaurant flushes the cart — warn first.
- **`place_food_order` is NOT idempotent** and places a REAL order. On 5xx call `get_food_orders` before any retry.
- Coupon is applied only when `coupon_discount > 0` (a non-zero `coupon_applied` with 0 discount is just a suggestion).
- No future-scheduled delivery in v1. Payment: COD ("Cash"); UPI and Swiggy Money were added later (2026-07 / 2026-09) — use `get_payment_options`.
- Don't poll `track_*` faster than every 10 s. Only recommend restaurants with `availabilityStatus: "OPEN"`.
- Always confirm (items, total, payment, full address) before placing; never place autonomously.
- Don't show raw IDs/tokens in UI; don't log tokens.
- Attribution: exact text **"Powered by Swiggy"** (official guidelines also require the square logo — MessMate deliberately uses text only, per the hackathon brief's "no trademarks" rule).

## Differences vs. the original MessMate brief
1. `get_addresses` must run first — `get_food_cart`, `fetch_food_coupons`, `apply_food_coupon` all **require** `addressId`. The orchestrator resolves it deterministically (it is not exposed to the LLM as a free tool).
2. Access is invite-only in v1; live mode needs Swiggy to accept the localhost redirect. Mock mode mirrors the documented schemas.
3. The brand rule is "Powered by Swiggy" (not "Powered by Swiggy MCP").
4. Payment is no longer COD-only, but MessMate keeps COD (`paymentMethod: "Cash"`) for the simplest confirmation story.
