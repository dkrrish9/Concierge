# Architecture & Ground-Truth System Contract

This document reflects the **actual code on disk** as of 21 Dec 2026. If code changes, update this file in the same change.

## 1. Real vs Simulated vs Roadmap Matrix

Never misrepresent simulated or roadmap functionality as live production behavior.

| Capability | Current Status | Exact Ground Truth |
| :--- | :--- | :--- |
| Deterministic split, budget cap, GST & invoice math | **Real (in code)** | Computed in `server/planner.js`; verified by `server/planner.test.js` (5/5 passing) |
| Dual isolated carts (no combined checkout) | **Real (in code)** | Separate Food & Instamart state, API routes, checkboxes, and buttons |
| Human-in-the-loop approval gate | **Real (in code)** | Both `/api/cart/*/approve` routes return HTTP `400` unless `humanConfirmed: true` |
| Natural-language prompt parsing (without key) | **Real regex fallback** | `parsePromptFallback()` in `server/planner.js` |
| Gemini tool-calling orchestration | **Wired, untested without key** | Uses REST `generateContent` in `server/gemini.js`; falls back to `deterministic-fallback` when `GEMINI_API_KEY` is missing or errors |
| Swiggy Food & Instamart OAuth 2.1 + PKCE + DCR | **Wired, untested live** | Implemented in `server/mcp.js`; requires live Swiggy user phone+OTP login |
| Swiggy Food & Instamart MCP tool calls | **Simulated unless token present** | Uses `simulateTool()` with real official tool names when no Bearer token exists; degrades to `simulated-fallback` on live HTTP/RPC error |
| Restaurant menus, dark-store SKUs, addresses | **Simulated data** | Hardcoded in `server/catalog.js` (placeholder campus addresses, synthetic GSTINs & FSSAI IDs) |
| Order IDs (`SWG-FD-*`, `SWG-IM-*`) | **Simulated when not live** | Generated from `Date.now().toString().slice(-6)` in `simulateTool()` |
| Tax invoices (CSV & Print PDF) | **Real export over simulated/draft data** | Client-side CSV download + `@media print` stylesheet in `InvoicePack.jsx`; GSTINs are synthetic placeholders unless live Swiggy invoices are connected |
| Live order tracking & payment status polling | **Not implemented** | `track_food_order`, `track_order`, `check_payment_status` are not called yet |
| Club Credit / Treasurer Approval Link | **Phase 2/3 roadmap (disabled UI)** | Non-interactive preview pill/card only; no backend endpoint exists |
| Database / multi-user auth / Wingmate group orders | **Not implemented** | Single in-memory `currentSession` object in `server/index.js` |

## 2. Runtime Data Flow

```text
React UI (client/src/App.jsx)
  │  Vite dev proxy: /api -> http://localhost:3001
  ▼
Express 5 API (server/index.js)
  ├── POST /api/plan
  │     └── orchestrateConciergePlan() (server/gemini.js)
  │           ├── No GEMINI_API_KEY (or API error) -> runDeterministicPipeline()
  │           └── GEMINI_API_KEY set -> Gemini REST tool-calling loop (max 6 turns)
  │                 ├── computePlan() (server/planner.js)  [ALL arithmetic]
  │                 └── callMcpTool() (server/mcp.js)      [Food & IM kept isolated]
  ├── POST /api/cart/im/approve   -> callMcpTool('im', 'checkout', ...)
  ├── POST /api/cart/food/approve -> callMcpTool('food', 'place_food_order', ...)
  └── GET /api/oauth/:server/{start,callback} + POST /api/oauth/:server/disconnect
```

## 3. Express API Contract (`server/index.js`)

| Method & Path | Request / Query | Response / Status |
| :--- | :--- | :--- |
| `GET /api/health` | — | `{ ok, gemini: { configured, model }, mcp: { food, im }, addresses }` — **never returns secret values** |
| `GET /api/preset` | — | `{ preset, addresses, presets[3] }` (`Hackathon 150`, `Workshop 60`, `Fest Crew 250`) |
| `POST /api/plan` | `{ eventType?, eventName?, headcount, budgetPerHead, vegPercent, allergies?, targetTime?, campusDropPoint?, prompt?, usePrompt? }` | `200`: `{ plan, foodCart, imCart, invoicePack, trace, aiMode, aiModel, aiMessage, approvals, mcp, aiError? }`; `400` on validation error |
| `POST /api/cart/food/approve` | `{ humanConfirmed: true }` | `200`: `{ approval, trace, invoicePack, approvals }`; `400` if `humanConfirmed` is falsy |
| `POST /api/cart/im/approve` | `{ humanConfirmed: true }` | `200`: `{ approval, trace, invoicePack, approvals }`; `400` if `humanConfirmed` is falsy |
| `GET /api/oauth/:server/start` | `:server` ∈ `food \| im` | `302` redirect to Swiggy `/auth/authorize` with PKCE `S256`; `502` on discovery/DCR error |
| `GET /api/oauth/:server/callback` | `?code=&state=` or `?error=` | `302` redirect to `${APP_BASE_URL}/?connected=<server>` or `/?oauthError=<msg>` |
| `POST /api/oauth/:server/disconnect` | `:server` ∈ `food \| im` | `200`: `{ ok: true, mcp }`; clears token while retaining registered `clientId` |
| `GET /{*splat}` | *(only when `client/dist` exists)* | Serves `client/dist/index.html` (Express 5 wildcard syntax) |

## 4. Deterministic Planner Invariants (`server/planner.js`)

- **Validation bounds:**
  - `headcount`: `30` to `300` (rounded integer; throws outside range).
  - `budgetPerHead`: `50` to `1000` INR (rounded integer; throws outside range).
  - `vegPercent`: `0` to `100` (rounded integer; throws outside range).
  - `allergies`: max 8 lowercased strings; `targetTime`: `HH:MM` (defaults to `13:00`).
- **Box counts:** `vegBoxes = Math.round((headcount * vegPercent) / 100)`, `nonVegBoxes = headcount - vegBoxes`.
- **Restaurant splitting:**
  - `totalBoxes > 80` and ≥ 2 open tier partners → **2 restaurants** using balanced integer split (`ceil`/`floor` on first, remainder on second).
  - `totalBoxes <= 80` → **1 restaurant**.
- **Tier selection order:** tries `{ premium, fullIm: true }` → `{ standard, fullIm: true }` → `{ value, fullIm: true }` → `{ value, fullIm: false }`, picking the first whose `grandTotal <= budgetCap` (or the last option if still over cap).
  - `fullIm: false` omits juice (`spin_juice_paperboat_30`) and snack crates (`spin_snacks_mix_25`), keeping water + plates + cups + cutlery.
- **Instamart pack scaling:** `qty = Math.ceil(headcount / sku.packSize)` so every head is covered (`unitsCovered >= headcount`).
- **Taxes & fees (code constants, illustrative for simulated catalog):**
  - Food MCP: `5%` GST (`SAC 996331`) on `(subtotal + packaging)`; packaging `₹3`/`₹4`/`₹6` per box (`value`/`standard`/`premium`); delivery fee `₹0` if restaurant subtotal `>= ₹5,000`, else `₹59`.
  - Instamart MCP: SKU-level GST — water `18%` (`HSN 2201`), fruit drinks `12%` (`HSN 2202`), snacks `12%` (`HSN 2106`), plates/cups `12%` (`HSN 4823`), wooden cutlery/napkins `12%` (`HSN 4419`); handling fee flat `₹49` (**note:** GST on handling fee is not modeled separately in code); delivery fee `₹0` if subtotal `>= ₹999`, else `₹35`.
  - All totals rounded to nearest rupee (`Math.round`); `cgst = sgst = round2(gst / 2)`.
- **Staggered delivery slots:**
  - Instamart slot = `targetTime - 60 min`.
  - Food slot = `targetTime - 15 min`.
- **Allergen check caveat:** checks `item.allergens` arrays in `server/catalog.js`; none of the current mock SKUs/dishes declare `peanuts` or `nuts` (current items list `dairy`, `gluten`, `egg`, `soy`, `sesame`).

## 5. Known Deliberate Simplifications

- `currentSession` and `sessions` / `pendingPkce` live in process memory (`server/index.js`, `server/mcp.js`). Server restart clears OAuth sessions, trace logs, and approvals.
- `pendingPkce` entries are not TTL-pruned until consumed.
- Single-organiser flow only (no login wall, no RBAC, no persistent DB).
- Invoice GSTINs/FSSAI numbers in `server/catalog.js` are synthetic placeholders — do not treat them as real legal entities.
