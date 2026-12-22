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

**Transport:** Streamable HTTP JSON-RPC 2.0 (`Content-Type: application/json`, `Accept: application/json, text/event-stream`, `Authorization: Bearer <token>`, `protocolVersion: '2025-03-26'`). Sends `notifications/initialized` once after `initialize`, saves `Mcp-Session-Id` only on `res.ok`, resets session and retries once on HTTP `404`, clears the auth session on HTTP `401`, uses a `10s` `AbortSignal.timeout` on MCP/OAuth `fetch()` calls (`3s` on disconnect `DELETE`), and parses SSE chunks incrementally matching JSON-RPC `id`.

## 2. Authentication: OAuth 2.1 + PKCE + Dynamic Client Registration

Swiggy MCP uses **per-user OAuth 2.1 (phone + OTP)** — **not** a static developer API key. Optionally, pre-issued tokens can be loaded from `SWIGGY_FOOD_ACCESS_TOKEN` / `SWIGGY_IM_ACCESS_TOKEN` (`.trim() || null`; whitespace-only values are ignored).

- Discovery (RFC 8414): `GET https://mcp.swiggy.com/.well-known/oauth-authorization-server` (validates `https:` origin & `issuer` when present)
- Protected Resource Metadata (RFC 9728): `GET https://mcp.swiggy.com/.well-known/oauth-protected-resource` *(not yet called)*
- Dynamic Client Registration (RFC 7591): `POST https://mcp.swiggy.com/auth/register` (`grant_types: ['authorization_code']`; caches `clientId` bound to `registeredRedirectUri` and re-registers if `redirect_uri` changes; dedupes concurrent DCR)
- Authorization Endpoint: `GET https://mcp.swiggy.com/auth/authorize` (`code_challenge_method=S256`, `scope=mcp:tools`; `redirect_uri` built from `OAUTH_REDIRECT_BASE_URL` → `APP_BASE_URL` → allowlisted local `Host` on `PORT`/`5173` → `http://127.0.0.1:${PORT}`; `state` bound to `HttpOnly; SameSite=Lax` cookie `swiggy_oauth_state_<server>` with `Max-Age=600` and `Secure` on `https:`; `pendingPkce` TTL 10 min, max `100` entries; callback compares `expectedState` via `timingSafeEqual`)
- Token Endpoint: `POST https://mcp.swiggy.com/auth/token` (returns Bearer JWT `access_token`; **`refresh_token` grant is not used** — on HTTP `401` the in-memory session is cleared so header status reverts to `simulated`)
- Logout / Revoke: `POST https://mcp.swiggy.com/auth/logout` *(not yet called on `/api/oauth/:server/disconnect`, which clears in-memory tokens/pending PKCE and sends a best-effort HTTP `DELETE` to the MCP endpoint when `Mcp-Session-Id` is present)*

> **Important:** In production outside `localhost`, Swiggy requires OAuth redirect URI allowlisting and review via Swiggy Builders Club. Localhost prototyping works without production approval.

## 3. Verified Tool Names (Invoked vs Documented-Only)

### Food MCP (`https://mcp.swiggy.com/food` — 20 documented tools)

- **Invoked by `server/gemini.js` / `server/index.js`:**
  - `get_addresses` *(deterministic pipeline)*
  - `search_restaurants`
  - `get_restaurant_menu`
  - `update_food_cart`
  - `fetch_food_coupons` *(deterministic pipeline)*
  - `place_food_order` *(only on `POST /api/cart/food/approve` with `humanConfirmed: true`)*
- **Documented by Swiggy, NOT called by prototype yet:**
  - `create_address`, `delete_address`, `search_menu`, `get_food_cart`, `flush_food_cart`, `apply_food_coupon`, `get_payment_options`, `confirm_order`, `check_payment_status`, `track_food_order`, `get_food_delivery_status` *(doc-check item: verify against live Swiggy manifest — `track_food_order` / `get_food_order_details` are confirmed counterparts)*, `get_food_orders`, `get_food_order_details`, `report_error`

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

> **Live schema caveat:** `simulateTool()` in `server/mcp.js` uses simplified JSON payloads for demo display. Real live `tools/call` arguments and responses on `mcp.swiggy.com` (especially `update_food_cart`, `place_food_order`, `update_cart`, and `checkout`) have **not yet been verified against an authenticated session**, and **`tools/list` is not called** yet. On live checkout failure, `mcp.js` degrades to `mode: 'simulated-fallback'` with `status: 'SIMULATED_FALLBACK'` (`approved: false` in `server/index.js`). On live success without an order ID in the response, `orderIds` / `orderId` is returned as `null` with `orderIdWarning` (never fabricated `SWG-*` IDs).

## 4. Gemini API Contract (`server/gemini.js`)

- **Endpoint:** `POST https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent` (`15s` `AbortSignal.timeout`; **`temperature` is intentionally omitted** because it is deprecated/unsupported on `gemini-3.5-flash-lite`)
- **Auth header:** `x-goog-api-key: ${GEMINI_API_KEY}` (`.trim()`med; never put in query string logs or client bundle)
- **Default `GEMINI_MODEL`:** `gemini-3.5-flash-lite` (`.trim()`med; overridable via `.env`; verify model availability on your key once connected)
- **Declared `functionDeclarations` (4 tools):**
  1. `swiggy_food_search({ addressId, query, tier? })` → proxies to Food MCP `search_restaurants` (`tier` stripped on live MCP)
  2. `swiggy_im_search({ addressId, query })` → proxies to Instamart MCP `search_products`
  3. `compute_deterministic_plan({ eventType?, headcount, budgetPerHead, vegPercent, allergies?, targetTime?, campusDropPoint? })` → calls `computePlan()` in `server/planner.js` (**LLM must never compute prices/splits**; locked to structured `baseInput` when `usePrompt === false`, and `prompt` is omitted from Gemini input)
  4. `stage_dual_carts({ confirmSeparateCarts })` → requires `confirmSeparateCarts === true`; runs after `compute_deterministic_plan` in parallel batches and calls `get_restaurant_menu`, `update_food_cart`, and `update_cart` separately
- **Fallback behavior:** If `GEMINI_API_KEY` is empty, the HTTP request fails/times out, `blockReason`/`finishReason` stops generation, or the 6-turn loop ends without both computing & staging dual carts, `orchestrateConciergePlan()` runs `runDeterministicPipeline()`, logs a `server: "gemini"`, `mode: "fallback"` entry, and returns `aiMode: "deterministic-fallback"` (with sanitized `aiError` when applicable). Filters out `thought: true` parts and echoes `functionCall.id` on `functionResponse`.
- **Trace note:** Entries with `server: "gemini"` record `mode: "live"` for tool calls or `mode: "fallback"` on error/incomplete loop. Entries with `server: "food"` or `"im"` record `mode: "live"`, `"simulated"`, or `"simulated-fallback"` independently.
