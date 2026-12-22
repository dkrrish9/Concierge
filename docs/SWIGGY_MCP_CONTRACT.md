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

**Transport:** Streamable HTTP JSON-RPC 2.0 (`Accept: application/json, text/event-stream`, `Mcp-Session-Id` header persisted after `initialize`, `protocolVersion: '2025-03-26'`).

## 2. Authentication: OAuth 2.1 + PKCE + Dynamic Client Registration

Swiggy MCP uses **per-user OAuth 2.1 (phone + OTP)** — **not** a static developer API key.

- Discovery (RFC 8414): `GET https://mcp.swiggy.com/.well-known/oauth-authorization-server`
- Protected Resource Metadata (RFC 9728): `GET https://mcp.swiggy.com/.well-known/oauth-protected-resource`
- Dynamic Client Registration (RFC 7591): `POST https://mcp.swiggy.com/auth/register`
- Authorization Endpoint: `GET https://mcp.swiggy.com/auth/authorize` (`code_challenge_method=S256`, `scope=mcp:tools`)
- Token Endpoint: `POST https://mcp.swiggy.com/auth/token` (returns Bearer JWT `access_token` + `refresh_token`)
- Logout / Revoke: `POST https://mcp.swiggy.com/auth/logout` *(not yet called on `/api/oauth/:server/disconnect`, which only clears in-memory tokens)*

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
  - `create_address`, `delete_address`, `search_menu`, `get_food_cart`, `flush_food_cart`, `apply_food_coupon`, `get_payment_options`, `confirm_order`, `check_payment_status`, `track_food_order`, `get_food_delivery_status`, `get_food_orders`, `get_food_order_details`, `report_error`

### Instamart MCP (`https://mcp.swiggy.com/im` — 16 documented tools)

- **Invoked by `server/gemini.js` / `server/index.js`:**
  - `get_addresses` *(deterministic pipeline)*
  - `search_products`
  - `update_cart`
  - `checkout` *(only on `POST /api/cart/im/approve` with `humanConfirmed: true`)*
- **Documented by Swiggy, NOT called by prototype yet:**
  - `create_address`, `delete_address`, `your_go_to_items`, `get_cart`, `clear_cart`, `get_payment_options`, `confirm_order`, `check_payment_status`, `track_order`, `get_delivery_status`, `get_orders`, `report_error`

### Identifier Hygiene (Do Not Mix Domains)

- **`addressId`**: Shared concept resolved from `get_addresses` on both servers.
- **`spinId` / `skuId`**: **Instamart MCP only** (`search_products` → `update_cart`).
- **`restaurantId` / `menuItemId` (and `variantsV2` / addons on live menus)**: **Food MCP only** — do **not** put `spinId` in Food MCP calls.

> **Live schema caveat:** `simulateTool()` in `server/mcp.js` uses simplified JSON payloads for demo display. Real live `tools/call` arguments and responses on `mcp.swiggy.com` (especially `update_food_cart`, `place_food_order`, `update_cart`, and `checkout`) have **not yet been verified against an authenticated session** — inspect the exact live schema via `tools/list` / Trace Drawer before relying on live checkout.

## 4. Gemini API Contract (`server/gemini.js`)

- **Endpoint:** `POST https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`
- **Auth header:** `x-goog-api-key: ${GEMINI_API_KEY}` (never put in query string logs or client bundle)
- **Default `GEMINI_MODEL`:** `gemini-3.5-flash-lite` (overridable via `.env`; verify model availability on your key once connected)
- **Declared `functionDeclarations` (4 tools):**
  1. `swiggy_food_search({ addressId, query, tier? })` → proxies to Food MCP `search_restaurants`
  2. `swiggy_im_search({ addressId, query })` → proxies to Instamart MCP `search_products`
  3. `compute_deterministic_plan({ eventType?, headcount, budgetPerHead, vegPercent, allergies?, targetTime?, campusDropPoint? })` → calls `computePlan()` in `server/planner.js` (**LLM must never compute prices/splits**)
  4. `stage_dual_carts({ confirmSeparateCarts })` → calls `get_restaurant_menu`, `update_food_cart`, and `update_cart` separately
- **Fallback behavior:** If `GEMINI_API_KEY` is empty or the Gemini HTTP request throws, `orchestrateConciergePlan()` runs `runDeterministicPipeline()` and returns `aiMode: "deterministic-fallback"` with `aiError` (if an API error occurred).
- **Trace note:** Entries with `server: "gemini"` record tool calls returned by Gemini with `mode: "live"`. Entries with `server: "food"` or `"im"` record `mode: "live"`, `"simulated"`, or `"simulated-fallback"` independently.
