# Architecture & Ground-Truth System Contract

This document reflects the **actual code on disk** as of 22 Dec 2026. If code changes, update this file in the same change.

## 1. Real vs Simulated vs Roadmap Matrix

Never misrepresent simulated or roadmap functionality as live production behavior.

| Capability | Current Status | Exact Ground Truth |
| :--- | :--- | :--- |
| Deterministic split, budget cap, GST & invoice math | **Real (in code)** | Computed in `server/planner.js`; verified by `server/*.test.js` (41 tests across 5 suites: planner, api, catalog, gemini, mcp) |
| Dual isolated carts (no combined checkout) | **Real (in code)** | Separate Food & Instamart state, API routes, checkboxes, and buttons |
| Human-in-the-loop approval gate | **Real (in code)** | Both `/api/cart/*/approve` routes return HTTP `400` unless strict `humanConfirmed === true` (plus `overBudgetConfirmed === true` when `!plan.withinBudget`) |
| Natural-language prompt parsing | **Real regex fallback** | `parsePromptFallback()` in `server/planner.js`; runs whenever `usePrompt === true && rawInput.prompt` (even when `GEMINI_API_KEY` is set) |
| Gemini tool-calling orchestration | **Wired, untested without key** | Uses REST `generateContent` in `server/gemini.js` (`30s` timeout, no `temperature` param); falls back to `deterministic-fallback` when `GEMINI_API_KEY` is missing, errors, hits `blockReason`/`finishReason`, or ends without computing & staging dual carts |
| Swiggy Food & Instamart OAuth 2.1 + PKCE + DCR | **Verified live on `localhost`** | Implemented in `server/mcp.js` (`10s` timeout, `HttpOnly; SameSite=Lax` state cookie, `clientId` bound to `registeredRedirectUri`, accepts `https://mcp.swiggy.com/auth` issuer); live OTP login verified on both `/food` and `/im` |
| Swiggy Food & Instamart MCP tool calls | **Live-verified read/stage; checkout untested live** | Uses `simulateTool()` when disconnected. When live: `tools/list`, `get_addresses`, `search_products`, `update_cart`, `search_restaurants`, `get_restaurant_menu`, `search_menu`, and `update_food_cart` are mapped to exact Swiggy schemas with `550 ms` pacing, `HTTP 429` retry/backoff, 5-min search cache, 1:1 cart readback sync, and Option A sequential 2-kitchen Food staging. `place_food_order` / `checkout` remain untested live to avoid real orders; failures degrade to `simulated-fallback` (`status: 'SIMULATED_FALLBACK'`, `approved: false`) |
| Restaurant menus, dark-store SKUs, addresses | **Live when connected; simulated fallback offline** | Hardcoded in `server/catalog.js` (placeholder campus addresses, synthetic GSTINs & FSSAI IDs) when disconnected; live Swiggy addresses, SKUs, and restaurants populate the UI when connected (with `lat`/`lng` fallback if account has 0 saved addresses) |
| Order IDs (`SWG-FD-*`, `SWG-IM-*`) | **Simulated when not live** | Generated from `Date.now().toString().slice(-6)` only when `mode !== 'live'`; live mode extracts MCP `content[]` IDs or returns `null` with `orderIdWarning` |
| Tax invoices (CSV & Print PDF) | **Real export over simulated/draft data** | Client-side CSV download (UTF-8 BOM, formula escaping, CRLF, `Totals` row) + `@media print` in `client/src/styles.css` (landscape `@page`, white background) with `print:overflow-visible` in `InvoicePack.jsx`; **live Swiggy tax invoices are not yet fetched**, so GSTINs/invoice numbers are always synthetic placeholders |
| Live order tracking & payment status polling | **Not implemented** | `track_food_order`, `track_order`, `check_payment_status` are not called yet |
| Club Credit / Treasurer Approval Link | **Phase 2/3 roadmap (disabled UI)** | Non-interactive preview pill/card only; no backend endpoint exists |
| Database / multi-user auth / Wingmate group orders | **Not implemented** | Single in-memory `currentSession` object in `server/index.js` (`SEC-02` prod multi-user blocker) |

## 2. Runtime Data Flow

```text
React UI (client/src/App.jsx)
  │  Vite dev/preview proxy: /api -> http://127.0.0.1:3001 (changeOrigin: false)
  ▼
Express 5 API (server/index.js, default HOST=127.0.0.1, json limit 16kb)
  ├── POST /api/plan (requireSameOrigin)
  │     └── orchestrateConciergePlan() (server/gemini.js)
  │           ├── No GEMINI_API_KEY (or API/loop error) -> runDeterministicPipeline()
  │           └── GEMINI_API_KEY set -> Gemini REST tool-calling loop (max 6 turns, 30s timeout)
  │                 ├── ensureLiveAddressesLoaded() -> get_addresses (live) / resolveServerAddress() (simulated)
  │                 ├── computePlan() (server/planner.js)  [ALL arithmetic]
  │                 └── callMcpTool() (server/mcp.js)      [Food & IM kept isolated]
  ├── POST /api/cart/im/approve   (requireSameOrigin) -> callMcpTool('im', 'checkout', ...)
  ├── POST /api/cart/food/approve (requireSameOrigin) -> callMcpTool('food', 'place_food_order', ...)
  └── GET /api/oauth/:server/{start,callback} + POST /api/oauth/:server/disconnect (requireSameOrigin)
```

## 3. Express API Contract (`server/index.js`)

Defaults: binds `HOST` (`127.0.0.1`), `express.json({ limit: '16kb' })`, `X-Powered-By` disabled, security headers (`nosniff`, `DENY`, `no-referrer`, CSP), `requireSameOrigin` (`403` on `Sec-Fetch-Site: cross-site` or disallowed `Origin`) on `POST` routes, and JSON error middleware (no HTML stack traces on malformed JSON).

| Method & Path | Request / Query | Response / Status |
| :--- | :--- | :--- |
| `GET /api/health` | — | `{ ok, gemini: { configured, model }, mcp: { food, im }, addresses, addressSource, liveAddressCount }` — **never returns secret values** |
| `GET /api/preset` | — | `{ preset, addresses, addressSource, presets[3] }` (`Hackathon 150`, `Workshop 60`, `Fest Crew 250`) |
| `POST /api/plan` | `{ eventType?, eventName?, headcount?, budgetPerHead?, vegPercent?, allergies?, targetTime?, campusDropPoint?, prompt?, usePrompt? }` *(all optional; `usePrompt` requires strict `true`)* | `200`: `{ plan, foodCart, imCart, invoicePack, trace, aiMode, aiModel, aiMessage, approvals, mcp, serverModes, addresses, addressSource, resolvedAddresses, aiError? }`; `400` on validation/JSON error; `403` cross-origin; `500` unexpected error |
| `POST /api/cart/food/stage/:index` | *(path `:index` ∈ `0 \| 1`)* | `200`: `{ ok, foodCart, trace, stagedIndex, toolError }`; Option A sequential staging for live Swiggy Food MCP (`requireSameOrigin`); `400` if invalid index or Food MCP not live |
| `POST /api/cart/food/approve` | `{ humanConfirmed: true, overBudgetConfirmed?, restaurantIndex? }` *(`overBudgetConfirmed: true` required if `!plan.withinBudget`; `restaurantIndex` used in Option A sequential mode)* | `200`: `{ approval, trace, foodCart, invoicePack, approvals, serverModes }`; `400` invalid body/unconfirmed/missing live `addressId`; `403` cross-origin; `409` duplicate/in-flight/plan-changed; `500` unexpected error |
| `POST /api/cart/im/approve` | `{ humanConfirmed: true, overBudgetConfirmed? }` *(`overBudgetConfirmed: true` required if `!plan.withinBudget`)* | `200`: `{ approval, trace, invoicePack, approvals, serverModes }`; `400` invalid body/unconfirmed/missing live `addressId`; `403` cross-origin; `409` duplicate/in-flight/plan-changed; `500` unexpected error |
| `GET /api/mcp/:server/tools` | `:server` ∈ `food \| im` | `200`: `{ server, tools, raw }` (live `tools/list` inspection); `400` if invalid server or disconnected; `502` on MCP error |
| `GET /api/oauth/:server/start` | `:server` ∈ `food \| im` | `400` JSON on invalid `:server`; `302` to Swiggy `/auth/authorize` with PKCE `S256` & `HttpOnly; SameSite=Lax` state cookie; redirects to `/?oauthError=...` on discovery/DCR error |
| `GET /api/oauth/:server/callback` | `?code=&state=` or `?error=&error_description=` | `400` JSON on invalid `:server`; strictly requires `expectedState` cookie (`timingSafeEqual`) & clears it; forwards `error_description` on error; `302` to `/?connected=<server>` or `/?oauthError=<msg>` |
| `POST /api/oauth/:server/refresh` | `:server` ∈ `food \| im` | `400` on invalid `:server`; `403` cross-origin; `200`: `{ ok, mcp }`; single-flight `refresh_token` rotation against `/auth/token` |
| `POST /api/oauth/:server/disconnect` | `:server` ∈ `food \| im` | `400` on invalid `:server`; `403` cross-origin; `200`: `{ ok: true, mcp, addresses, addressSource }`; clears token/MCP session/pending PKCE (best-effort MCP `DELETE` + `POST /auth/logout`, `expired: false`) while retaining `clientId` + `registeredRedirectUri` |
| `ALL /api/*` | *(unmatched API path)* | `404`: `{ error: 'API route not found.' }` (JSON catch-all before SPA fallback) |
| `GET /{*splat}` | *(only when `client/dist/index.html` exists)* | Serves `client/dist/index.html` (`Cache-Control: no-cache`; `/assets/*` cached `1y, immutable`) |

**URL & Redirect Env Behavior:**
- `APP_BASE_URL` (optional): when unset, OAuth callback redirects use relative `/?...` paths (safe for single-server prod on `:3001`); when set (e.g. `http://localhost:5173`), redirects normalize via `new URL('/', APP_BASE_URL)`.
- `OAUTH_REDIRECT_BASE_URL` (optional): explicit origin for Swiggy OAuth `redirect_uri`; falls back to `APP_BASE_URL`, then allowlisted local `Host` (`localhost`/`127.0.0.1`/`[::1]` on `PORT` or `5173`), then `http://127.0.0.1:${PORT}`.

## 4. Deterministic Planner Invariants (`server/planner.js`)

- **Validation bounds:**
  - `headcount`: `30` to `300` (strict number — rejects `null`, booleans, objects, blank strings; rounded integer).
  - `budgetPerHead`: `50` to `1000` INR (strict number; rounded integer).
  - `vegPercent`: `0` to `100` (strict number; rounded integer).
  - `allergies`: max 8 lowercased strings; `targetTime`: `HH:MM` or `H:MM AM/PM` (defaults to `13:00`, throws `ValidationError` on invalid time; adds `(prev day)` + `dayOffset` when staggered slot wraps past midnight); unknown `campusDropPoint` throws `ValidationError`.
- **Box counts:** `vegBoxes = Math.round((headcount * vegPercent) / 100)`, `nonVegBoxes = headcount - vegBoxes`.
- **Restaurant splitting:**
  - `totalBoxes > 80` and ≥ 2 open tier partners → **2 restaurants** with **`ceil`/`ceil` on `chosen[0]`** (`Math.ceil(vegBoxes / 2)`, `Math.ceil(nonVegBoxes / 2)`) and `floor`/`floor` on `chosen[1]` — intentionally preserved so Preset 1 matches `53V+23NV` (76) / `52V+22NV` (74) in `docs/DEMO_AND_FACTS.md` and Slide 3.
  - `totalBoxes <= 80` → **1 restaurant**.
  - `maxBoxesPerSlot` is enforced per kitchen (throws `ValidationError` if exceeded).
- **Tier selection order:** tries `{ premium, fullIm: true }` → `{ standard, fullIm: true }` → `{ value, fullIm: true }` → `{ value, fullIm: false }`, picking the first whose `grandTotal <= budgetCap` (or the last option if still over cap, populating `overBudgetReason`).
  - `fullIm: false` omits juice (`spin_juice_paperboat_30`) and snack crates (`spin_snacks_mix_25`), keeping water + plates + cups + cutlery.
- **Instamart pack scaling:** `qty = Math.ceil(headcount / sku.packSize)` so every head is covered (`unitsCovered >= headcount`).
- **Taxes, rounding & fees (code constants, illustrative for simulated catalog):**
  - Food MCP: `5%` GST (`SAC 996331`) on `(subtotal + packaging)`; packaging `₹3`/`₹4`/`₹6` per box (`value`/`standard`/`premium`); delivery fee `₹0` if **that restaurant's** subtotal `>= ₹5,000`, else `₹59` (causes a per-kitchen waiver cliff on `value` tier at `80 → 81` boxes).
  - Instamart MCP: SKU-level GST — water `18%` (`HSN 2201`), fruit drinks `12%` (`HSN 2202`), snacks `12%` (`HSN 2106`), plates/cups `12%` (`HSN 4823`), wooden cutlery/napkins `12%` (`HSN 4419`); handling fee flat `₹49` (**note:** GST on handling fee is not modeled separately in code); delivery fee `₹0` if subtotal `>= ₹999`, else `₹35`. Invoice `hsnSac`, GST range label, and category are derived dynamically from `imCart.items`.
  - Instamart line items (`lineSubtotal`, `gstAmount`, `lineTotal`) use `round2`; invoice/cart totals (`subtotal`, `gst`, `total`) use `roundRupee` (`Math.round`); `cgst = sgst = round2(gst / 2)`. `buildInvoicePack()` formats dates in `Asia/Kolkata`.
- **Staggered delivery slots:**
  - Instamart slot = `targetTime - 60 min`.
  - Food slot = `targetTime - 15 min`.
- **Allergen check caveat:** checks `item.allergens` arrays on **both** Food and Instamart items in `server/catalog.js`; none of the current mock SKUs/dishes declare `peanuts` or `nuts` (current items list `dairy`, `gluten`, `egg`, `soy`, `sesame`; `Spice Route Kitchen`'s `mi_srk_veg_01` was updated to Mint Raita & Gravy).

## 5. Known Deliberate Simplifications

- **Single-organiser in-memory session (`SEC-02` prod multi-user blocker):** `currentSession` and `sessions` / `pendingPkce` live in process memory (`server/index.js`, `server/mcp.js`). Server restart clears OAuth sessions, trace logs, and approvals; multi-user hosting would share live tokens and carts across users.
- **OAuth token lifecycle:** DCR requests `grant_types: ['authorization_code', 'refresh_token']`. `server/mcp.js` tracks JWT `exp` / `expires_in` (exposed safely via `/api/health` for the header countdown pill), rotates `refresh_token` single-flight proactively (within 10s of expiry) and on HTTP `401` / JSON-RPC `-32001`, calls best-effort `POST /auth/logout` on disconnect, and sets `expired: true` (red `Expired · Reconnect` pill) if refresh fails or no refresh token exists. `app.set('trust proxy', 1)` is enabled for reverse-proxy `https`.
- **Synthetic GSTINs & pre-Sep 2025 GST slabs:** Invoice GSTINs/FSSAI/invoice numbers in `server/catalog.js` are synthetic placeholders (live Swiggy tax invoices are not fetched yet); Instamart GST slabs remain pre-Sep 2025 GST 2.0 (`CAT-02`) to match Slide 3 totals until a coordinated resync.
- **Operational bounds:** `trace` is capped at `200` entries (`MAX_TRACE`); `fetch()` timeouts are `10s` for MCP (`3s` on disconnect `DELETE`) and `30s` for Gemini; `pendingPkce` expires after 10 min (max `100` entries) and binds `state` to an `HttpOnly; SameSite=Lax` cookie; DCR `clientId` is bound to `registeredRedirectUri` and re-registers if it changes.
- **Catalog capacity vs stock:** `maxBoxesPerSlot` is enforced on Food splits (`server/planner.js`); Instamart `stock` is surfaced in simulated search metadata rather than hard-blocked during planning.
