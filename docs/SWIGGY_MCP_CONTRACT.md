# Swiggy MCP & Gemini API Contract

Ground-truth integration reference compiled from official Swiggy MCP documentation (`mcp.swiggy.com` / `Swiggy/swiggy-mcp-server-manifest`) verified on 21 Dec 2026, mapped against what this repo **actually invokes**.

## 1. Swiggy MCP Endpoints

Swiggy splits services into **separate MCP servers** with **separate user sessions** and **separate carts**.

| Server | URL | Used in Prototype? |
| :--- | :--- | :--- |
| Swiggy Food MCP | `https://mcp.swiggy.com/food` | **Yes** (`server/mcp.js`) |
| Swiggy Instamart MCP | `https://mcp.swiggy.com/im` | **Yes** (`server/mcp.js`) |
| Swiggy Dineout MCP | `https://mcp.swiggy.com/dineout` | No (out of MVP scope) |
| Swiggy Scenes MCP | `https://mcp.swiggy.com/scenes` | No (out of MVP scope) |

**Transport:** Streamable HTTP JSON-RPC 2.0 (`Content-Type: application/json`, `Accept: application/json, text/event-stream`, `Authorization: Bearer <token>`, `protocolVersion: '2025-03-26'`). Sends `notifications/initialized` once after `initialize`, saves `Mcp-Session-Id` only on `res.ok`, resets session and retries once on HTTP `404`, clears the auth session on HTTP `401`, serializes live requests with `550 ms` pacing and automatic `HTTP 429` retry/backoff (honoring `Retry-After`), caches live search/menu results for 5 minutes, uses a `10s` `AbortSignal.timeout` on MCP/OAuth `fetch()` calls (`3s` on disconnect `DELETE`), and parses SSE chunks incrementally matching JSON-RPC `id`.

## 2. Authentication: OAuth 2.1 + PKCE + Dynamic Client Registration

Swiggy MCP uses **per-user OAuth 2.1 (phone + OTP)** — **not** a static developer API key. Optionally, pre-issued tokens can be loaded from `SWIGGY_FOOD_ACCESS_TOKEN` / `SWIGGY_IM_ACCESS_TOKEN` (`.trim() || null`; whitespace-only values are ignored).

- Discovery (RFC 8414): `GET https://mcp.swiggy.com/.well-known/oauth-authorization-server` (live endpoint returns `issuer: "https://mcp.swiggy.com/auth"`; validates `https:` origin `https://mcp.swiggy.com` and accepts `""` or `"/auth"` path)
- Protected Resource Metadata (RFC 9728): `GET https://mcp.swiggy.com/.well-known/oauth-protected-resource` *(not yet called)*
- Dynamic Client Registration (RFC 7591): `POST https://mcp.swiggy.com/auth/register` (`grant_types: ['authorization_code', 'refresh_token']`; caches `clientId` bound to `registeredRedirectUri` and re-registers if `redirect_uri` changes; dedupes concurrent DCR)
- Authorization Endpoint: `GET https://mcp.swiggy.com/auth/authorize` (`code_challenge_method=S256`, `scope=mcp:tools`; `redirect_uri` built from `OAUTH_REDIRECT_BASE_URL` → `APP_BASE_URL` → allowlisted local `Host` on `PORT`/`5173` → `http://127.0.0.1:${PORT}`; `state` bound to `HttpOnly; SameSite=Lax` cookie `swiggy_oauth_state_<server>` with `Max-Age=600` and `Secure` on `https:`; `pendingPkce` TTL 10 min, max `100` entries; callback strictly requires `expectedState` cookie and compares via `timingSafeEqual`; forwards `error_description` on OAuth errors)
- Token Endpoint: `POST https://mcp.swiggy.com/auth/token` (returns Bearer JWT `access_token` + optional `refresh_token`; tracks JWT `exp` / `expires_in` for live countdown; performs single-flight `refresh_token` rotation proactively within 10s of expiry and on HTTP `401` / JSON-RPC `-32001`; if refresh fails or no refresh token exists, clears the in-memory session with `expired: true` so the UI pill turns red `Expired · Reconnect`)
- Logout / Revoke: `POST https://mcp.swiggy.com/auth/logout` (called best-effort alongside MCP HTTP `DELETE` on `/api/oauth/:server/disconnect`, which clears in-memory tokens and pending PKCE with `expired: false`)

> **Important:** In production outside `localhost`, Swiggy requires OAuth redirect URI allowlisting and review via Swiggy Builders Club. Localhost prototyping works without production approval.

## 3. Verified Tool Names (Invoked vs Documented-Only)

### Food MCP (`https://mcp.swiggy.com/food` — 20 documented tools)

- **Invoked by `server/gemini.js` / `server/index.js`:**
  - `tools/list` *(live schema inspection via `GET /api/mcp/:server/tools`)*
  - `get_addresses` *(populates Drop Point dropdown in live mode)*
  - `search_restaurants`
  - `get_restaurant_menu` *(used when a live `addressId` is selected)*
  - `search_menu` *(used with `latitude`/`longitude` fallback when account has 0 saved addresses)*
  - `update_food_cart` *(Option A sequential 2-kitchen staging via `POST /api/cart/food/stage/:index`)*
  - `fetch_food_coupons` *(simulated pipeline only; skipped during live plan generation to avoid extra `429` pressure)*
  - `place_food_order` *(only on `POST /api/cart/food/approve` with `humanConfirmed: true`)*
- **Documented by Swiggy, NOT called by prototype yet:**
  - `create_address`, `delete_address`, `get_food_cart`, `flush_food_cart`, `apply_food_coupon`, `get_payment_options`, `confirm_order`, `check_payment_status`, `track_food_order`, `get_food_delivery_status` *(doc-check item: verify against live Swiggy manifest — `track_food_order` / `get_food_order_details` are confirmed counterparts)*, `get_food_orders`, `get_food_order_details`, `report_error`

### Instamart MCP (`https://mcp.swiggy.com/im` — 16 documented tools)

- **Invoked by `server/gemini.js` / `server/index.js`:**
  - `tools/list` *(live schema inspection via `GET /api/mcp/:server/tools`)*
  - `get_addresses` *(populates Drop Point dropdown in live mode)*
  - `search_products`
  - `update_cart`
  - `checkout` *(only on `POST /api/cart/im/approve` with `humanConfirmed: true`)*
- **Documented by Swiggy, NOT called by prototype yet:**
  - `create_address`, `delete_address`, `your_go_to_items`, `get_cart`, `clear_cart`, `get_payment_options`, `confirm_order`, `check_payment_status`, `track_order`, `get_delivery_status`, `get_orders`, `report_error`

### Identifier Hygiene (Do Not Mix Domains)

- **`addressId`**: In **simulated** mode, uses hardcoded `addr_campus_*` from `server/catalog.js`. In **live** mode, resolves the account's live `addressId` via `get_addresses` on each connected server first (`extractAddresses()`), and blocks live checkout with HTTP `400` if none is resolved.
- **`spinId` / `skuId`**: **Instamart MCP only** (`search_products` → `update_cart` → `checkout`).
- **`restaurantId` / `menuItemId` (and `variantsV2` / addons on live menus)**: **Food MCP only** — do **not** put `spinId` in Food MCP calls. Local-catalog `tier` is **stripped** before live `search_restaurants` calls.

> **Live schema verification status (verified 22 Dec 2026 on `localhost`):**
> `tools/list`, `get_addresses`, `search_products`, `update_cart`, `search_restaurants`, `get_restaurant_menu`, `search_menu`, and `update_food_cart` have been **verified live** against authenticated `mcp.swiggy.com/im` and `mcp.swiggy.com/food` sessions and mapped to Swiggy's exact schemas:
> - `im :: search_products({ addressId | latitude, longitude, query })` → parses `variations[]` (`spinId`, `skuId`, `quantityDescription`, `price.offerPrice`, `maxQuantity`, `maxQuantityMessage`), preferring variants with `maxQuantity > 1`.
> - `im :: update_cart({ selectedAddressId | latitude, longitude, items: [{ spinId, skuId?, quantity }] })` → 1:1 synced from `billBreakdown` (`Item Total`, `Handling Fee`, `Delivery Partner Fee`, `To Pay`), `cartTotalAmount`, `items[]`, and `reducedQuantityItems[]`.
> - `food :: search_restaurants({ addressId | latitude, longitude, query })` (`tier` stripped).
> - `food :: get_restaurant_menu({ addressId, restaurantId, page, pageSize })` (or `search_menu` when using `lat`/`lng`).
> - `food :: update_food_cart({ restaurantId, restaurantName, addressId | latitude, longitude, cartItems: [{ menu_item_id, quantity }] })` → 1:1 synced from `data.pricing` (`item_total`, `delivery_charge`, `taxes_and_charges`, `to_pay`, all in **rupees**) and `data.offers` (`coupon_applied`, `coupon_discount`). Food MCP enforces **1 restaurant per cart**, handled via Option A sequential staging (`POST /api/cart/food/stage/:index`).
> - **Not yet executed live:** `place_food_order` and `checkout` are intentionally untested against live Swiggy to avoid placing real paid orders. On live checkout failure, `mcp.js` degrades to `mode: 'simulated-fallback'` with `status: 'SIMULATED_FALLBACK'` (`approved: false` in `server/index.js`). On live success without an order ID in the response, `orderIds` / `orderId` is returned as `null` with `orderIdWarning` (never fabricated `SWG-*` IDs).
> - **App mirror note:** Instamart MCP shares the server-side cart (`cartId`) with the Swiggy mobile app (the phone UI may cache an older snapshot until cleared/mutated), whereas Food MCP keeps its own server-side cart (`cart_id`) not mirrored into the mobile app's Food tab.

## 4. Gemini API Contract (`server/gemini.js`)

- **Endpoint:** `POST https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent` (`30s` `AbortSignal.timeout`; **`temperature` is intentionally omitted** because it is deprecated/unsupported on `gemini-3.5-flash-lite`)
- **Auth header:** `x-goog-api-key: ${GEMINI_API_KEY}` (`.trim()`med; never put in query string logs or client bundle)
- **Default `GEMINI_MODEL`:** `gemini-3.5-flash-lite` (`.trim()`med; overridable via `.env`; verify model availability on your key once connected)
- **Declared `functionDeclarations` (4 tools):**
  1. `swiggy_food_search({ addressId, query, tier? })` → proxies to Food MCP `search_restaurants` (`tier` stripped on live MCP)
  2. `swiggy_im_search({ addressId, query })` → proxies to Instamart MCP `search_products`
  3. `compute_deterministic_plan({ eventType?, headcount, budgetPerHead, vegPercent, allergies?, targetTime?, campusDropPoint? })` → calls `computePlan()` in `server/planner.js` (**LLM must never compute prices/splits**; locked to structured `baseInput` when `usePrompt === false`, and `prompt` is omitted from Gemini input)
  4. `stage_dual_carts({ confirmSeparateCarts })` → requires `confirmSeparateCarts === true`; runs after `compute_deterministic_plan` in parallel batches and calls `update_food_cart` and `update_cart` separately (plus `get_restaurant_menu` / `search_products` in simulated mode, or via `discoverLiveCatalog` if not yet computed)
- **Fallback behavior:** If `GEMINI_API_KEY` is empty, the HTTP request fails/times out, `blockReason`/`finishReason` stops generation, or the 6-turn loop ends without both computing & staging dual carts, `orchestrateConciergePlan()` runs `runDeterministicPipeline()`, logs a `server: "gemini"`, `mode: "fallback"` entry, and returns `aiMode: "deterministic-fallback"` (with sanitized `aiError` when applicable). Filters out `thought: true` parts and echoes `functionCall.id` on `functionResponse`.
- **Trace note:** Entries with `server: "gemini"` record `mode: "live"` for tool calls or `mode: "fallback"` on error/incomplete loop. Entries with `server: "food"` or `"im"` record `mode: "live"`, `"simulated"`, or `"simulated-fallback"` independently.
