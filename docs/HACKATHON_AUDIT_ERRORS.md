# Swiggy Campus Concierge — Full-Stack Hackathon Audit & Fix Spec

> **Purpose:** Complete, agent-ready error ledger from a 20-subagent read-only audit covering Frontend (6), Backend (6), and Cross-Cutting/Security/Docs/Judging/Runtime (8). Every issue includes exact `file:line` locations, verified evidence, impact, and a minimal fix recipe so an agent can resolve items systematically without re-auditing the repo.

- **Audit Date:** 2026-12-22 (IST) — Round 1 submission deadline: **22 Dec 2026**
- **Repo:** `/Users/harshitraj/OpenSource/swiggy` (branch `main`, HEAD `07db070`)
- **Verified Baseline (`XC-8`):**
  - Toolchain: `node v24.13.0`, `npm 11.6.2`
  - Syntax: `node --check` **PASS** on all 8 `.js`/`.mjs` files
  - Unit tests: `npm test` → **5 pass / 0 fail** (35.25 ms, `server/planner.test.js` only)
  - Client build: `npm run build` → **0 errors, 0 warnings** (655 ms, Vite `v6.4.6`; `dist/index.html` 0.86 kB, `dist/assets/index-Cd70QWBY.css` 29.70 kB, `dist/assets/index-DOQneuiz.js` 196.49 kB)
  - Dependencies: `npm audit --offline` → **0 vulnerabilities** (`client` & `server`)
  - Git history: `.env` has **0 commits** in history and is gitignored (`.gitignore:3`).
- **Severity Totals (deduplicated across 20 subagents):** `0 CRITICAL` in offline fallback mode (`1` prod-only blocker if multi-user hosted: `SEC-02`) · **P0 Must-Fix (High / Release-Blockers)** · **P1 Important (Medium)** · **P2 Polish & Doc Sync (Low)**

---

## Agent Rules & Guardrails Before Editing

1. **Confidentiality (`README.md:5`, `AGENT.md:34`):** Never publish, deploy publicly, or push this repo/video/deck outside reviewers. **Manual check:** `origin` is `https://github.com/dkrrish9/Concierge.git` — verify it is **Private**.
2. **Secrets:** Never read, print, log, or commit `.env` or any API/OAuth token.
3. **Sync Rule for Numeric Changes:** Changing **GST 2.0 rates** (`CAT-02`), **Paper Boat price** (`CAT-04`), or **Mirchi Ka Salan** (`CAT-01` if prices change) alters computed totals — **do not** edit prices/GST slabs unless you simultaneously re-sync `docs/DEMO_AND_FACTS.md`, `AGENT.md`, golden tests, and your 5-slide PDF deck (Slide 3).
4. **Honesty Rule (`AGENT.md:12`):** Never claim Food + Instamart merge into one cart, never label `simulated` or `simulated-fallback` MCP/invoice data as `live`, never fabricate primary research stats (`[N]/[X]/[Y]/[Z]`), and never present illustrative GMV as Swiggy actuals.
5. **Preserve Existing Invariants:** Keep `vegBoxes + nonVegBoxes === headcount`, `cgst + sgst === gst`, `foodTotal + instamartTotal === grandTotal`, separate `food`/`im` endpoints/sessions/checkouts, and `thoughtSignature` preservation (`contents.push(modelContent)` in `server/gemini.js:200`).

---

## Recommended Execution Order (Coupled Fixes)

1. **Batch 1 — Honesty & Safety Quick Wins (no math drift):** `HON-01`..`HON-06`, `API-01`..`API-06`, `MCP-01`, `TD-01`..`TD-03`, `INV-01`..`INV-04`, `CAT-01` (swap accompaniment name without changing price), `DEMO-01`..`DEMO-03`.
2. **Batch 2 — Prompt Parser & Core Backend Hardening:** `PLN-01`..`PLN-05`, `API-07`..`API-10`, `AI-01`..`AI-08`, `MCP-02`..`MCP-08`, `CFG-01`..`CFG-05`. *(Note: `API-06` + `CFG-02` + `CFG-03` + `MCP-07` all touch OAuth `redirect_uri` / `APP_BASE_URL` — fix together.)*
3. **Batch 3 — Frontend Resilience, UX, Print, A11y & Mobile:** `FE-01`..`FE-12`, `TD-04`..`TD-06`, `INV-05`..`INV-07`, `CSS-01`..`CSS-08`, `A11Y-01`..`A11Y-09`.
4. **Batch 4 — Tests (after Batch 1–2 behavior stabilizes):** `TEST-01`..`TEST-06` (export `app` in `server/index.js`, update `"test"` glob in `package.json`).
5. **Batch 5 — Optional Domain/GST 2.0 Resync + Docs:** `CAT-02`..`CAT-08`, `DOC-01`..`DOC-06`.

---

## Master Issue Index

| ID | Priority | Severity | Area | Primary File(s) | Summary | Found By |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `HON-01` | P0 | HIGH | Honesty | `TraceDrawer.jsx:38` | Hardcodes `"Live MCP JSON-RPC Trace"` when simulated | `XC-6`, `FE-3`, `FE-2`, `XC-5`, `XC-4` |
| `HON-02` | P0 | HIGH | Honesty | `InvoicePack.jsx:50,78,199`, `planner.js:457` | `&&` hides simulated GSTIN note in mixed mode; unconditional `"Swiggy-issued tax invoice"` claim | `XC-6`, `FE-4`, `FE-2`, `XC-5`, `XC-3` |
| `HON-03` | P0 | HIGH | Honesty | `App.jsx:45-52,157-161`, `TraceDrawer.jsx:96-104` | `simulated-fallback` checkout renders green `Confirmed`, hides `fallbackError`, omits mode in toast/CSV | `FE-2`, `FE-3`, `XC-5`, `XC-4`, `BE-4` |
| `HON-04` | P0 | HIGH | Honesty | `App.jsx:212-220`, `gemini.js:288-296` | Header stays `Gemini: Live` after runtime fallback; `!computed \|\| !staged` returns `aiMode: 'gemini-live'` | `XC-6`, `BE-5`, `BE-6`, `XC-3`, `XC-4` |
| `HON-05` | P0 | HIGH | Honesty | `index.js:118-120,168` | Live checkout silently fabricates synthetic `SWG-FD-*`/`SWG-IM-*` order IDs if live MCP omits them | `BE-1`, `XC-3` |
| `HON-06` | P0 | HIGH | Honesty | `gemini.js:75-87,166,215-218`, `index.js:103,156` | `addressId` is never resolved from `get_addresses`; hardcoded `addr_campus_*` sent in live mode | `XC-4` |
| `CAT-01` | P0 | HIGH | Catalog | `catalog.js:119-123` | `Mirchi Ka Salan` contains peanut & sesame paste inside flagship `"peanut-free"` preset | `BE-3` |
| `PLN-01` | P0 | HIGH | Planner | `planner.js:91-99` | `parsePromptFallback` truncates `₹30000 total` → `3000` → `bph: 20` → HTTP `400`; drops commas & `k` | `BE-2`, `BE-6`, `XC-8` |
| `PLN-02` | P0 | HIGH | Planner | `planner.js:88,101-139` | Misses `"150-person"`, `"nut-free"`, `"eggs-free"`, `"veg only"`, `"80:20 non-veg"`; `"sac"` matches `"transaction"`; double-emits peanuts+nuts | `BE-2`, `BE-6`, `XC-8` |
| `API-01` | P0 | HIGH | Security / API | `index.js:21` | No Express error middleware — malformed JSON `{bad` leaks HTML stack trace & local paths | `BE-1`, `XC-8` |
| `API-02` | P0 | HIGH | API | `index.js:226-232` | SPA catch-all swallows unknown `GET /api/*` (incl. `/api/nope`, `/api/oauth/status`) with `200 text/html` | `BE-1`, `XC-2`, `XC-8` |
| `API-03` | P0 | HIGH | Security / API | `index.js:94,147,75` | Truthy `!req.body?.humanConfirmed` accepts `"false"`/`1`/`{}`; `usePrompt: "false"` truthy | `BE-6`, `BE-1`, `XC-3`, `XC-4` |
| `API-04` | P0 | HIGH | Security / API | `index.js:92-190`, `App.jsx:143-156` | No idempotency guard (`409`), allows approving over-budget plans (`-₹9,045`), async `currentSession` race | `BE-1`, `XC-1`, `XC-8`, `FE-1` |
| `API-05` | P0 | HIGH | Security | `index.js:234,73,92,145,217` | Binds all interfaces (`::`) with unauthenticated mutation/CSRF endpoints on shared Wi-Fi | `BE-1`, `XC-1` |
| `API-06` | P0 | HIGH | Security / OAuth | `index.js:196`, `mcp.js:77-94` | Trusts `Host`/`req.protocol` for OAuth `redirect_uri`; caches DCR `clientId` blindly (poisonable) | `BE-1`, `BE-4`, `XC-1`, `XC-2` |
| `MCP-01` | P0 | HIGH | Security | `mcp.js:4-27,49-56,71,122` | Plain-object `:server` lookup accepts `__proto__`/`toString`/`constructor` (prototype replacement) | `BE-4`, `XC-1` |
| `TD-01` | P0 | HIGH | TraceDrawer | `TraceDrawer.jsx:79` | Flex items with `overflow-hidden` lack `shrink-0` — expanded cards compress & clip instead of scrolling | `FE-3` |
| `TD-02` | P0 | HIGH | TraceDrawer | `mcp.js:317`, `gemini.js:272`, `TraceDrawer.jsx:76,80` | Duplicate `food-1`/`im-1` trace IDs collide in React `key` and couple expand/collapse state | `FE-3`, `FE-1`, `XC-7` |
| `INV-01` | P0 | HIGH | Print / Invoice | `InvoicePack.jsx:144-205`, `styles.css:39-43`, `App.jsx:307-316` | Print PDF clips 9-col table, prints error/notice banners, leaves `html` gradient | `FE-5`, `FE-4` |
| `CFG-01` | P0 | HIGH | Config | `.gitignore:5`, `README.md:24,61,75` | `.env.example` is gitignored & untracked — breaks fresh-clone setup & README links | `XC-2`, `XC-6`, `XC-1` |
| `CFG-02` | P0 | HIGH | Config / OAuth | `index.js:19`, `.env.example:7` | `APP_BASE_URL` defaults to `:5173`, breaking OAuth callback in single-server prod (`:3001`) | `XC-2`, `BE-1` |
| `DEMO-01` | P0 | HIGH | Hackathon UX | `App.jsx:264-277,573,705,827` | Hero lacks campus pain statement & "Why Swiggy?"; heavy jargon (`2 + 1 Pod`, `Zero Fake Merge`, raw IDs) | `XC-6` |
| `DEMO-02` | P0 | HIGH | Hackathon UX | `App.jsx:630-637,22,808-834` | `"no peanuts"` shows silent blank when 0 matches; missing `'sesame'` pill; meal cards omit `allergens` | `XC-6`, `XC-5`, `FE-1`, `XC-3` |
| `DEMO-03` | P0 | HIGH | Hackathon UX | `App.jsx:884`, `InvoicePack.jsx:204` | Missing post-approval `"View Collated Invoice Pack →"` CTA & GST `<tfoot>` Totals row | `XC-6`, `FE-4` |
| `SEC-01` | P1 | HIGH | Security (LAN) | `index.js:21`, `gemini.js:130,158` | Unvalidated 1 MB `req.body.prompt` reaches `parsePromptFallback` & Gemini before `validateEventInput()` | `XC-1`, `BE-5` |
| `SEC-02` | P1 | PROD-BLOCKER | Security (Multi-user) | `index.js:23-28`, `mcp.js:12-27` | Process-wide singleton `currentSession` & `sessions` share live Swiggy tokens across all users | `XC-1`, `BE-4` |
| `AI-01` | P1 | HIGH | Gemini | `gemini.js:157-168,220` | Gemini can overwrite structured inputs & clear `allergies` even when `usePrompt === false` | `BE-5`, `XC-1` |
| `AI-02` | P1 | HIGH | Gemini | `gemini.js:179-193` | No `AbortSignal.timeout` on Gemini `fetch()` (up to 6 turns can hang indefinitely) | `BE-5`, `XC-1`, `BE-6` |
| `AI-03` | P1 | MEDIUM | Gemini | `gemini.js:197-209,288-301` | Ignores `blockReason`/`finishReason`, pushes `undefined` `modelContent`, unverified prose totals | `BE-5`, `BE-6` |
| `AI-04` | P1 | MEDIUM | Gemini | `gemini.js:220,232-266` | `stage_dual_carts` ordering/staleness bug; ignores `confirmSeparateCarts`; unvalidated search `call.args` | `BE-5`, `XC-4` |
| `AI-05` | P1 | MEDIUM | Gemini | `gemini.js:191` | Sends deprecated/unsupported `temperature: 0.1` to `gemini-3.5-flash-lite` | `XC-4` |
| `AI-06` | P1 | MEDIUM | Gemini | `gemini.js:194-196,302-312` | Raw upstream error body leaked in `aiError`; no `gemini` fallback trace entry | `BE-5`, `BE-1`, `XC-1` |
| `AI-07` | P1 | LOW | Gemini | `gemini.js:202,204-208,283` | Drops `functionCall.id`; non-object `functionResponse` unwrapped; doesn't filter `thought: true` parts | `BE-5` |
| `AI-08` | P1 | LOW | Gemini | `gemini.js:4,8,45-57,132,274,280` | No `.trim()` on key/model; missing tool param descriptions; truncated trace endpoint; cumulative `durationMs` | `BE-5`, `FE-3`, `XC-4` |
| `MCP-02` | P1 | MEDIUM | MCP | `mcp.js:64,78,135,174,185` | No `fetch()` timeouts; `res.text()` hangs on open SSE streams | `BE-4`, `XC-1`, `BE-6` |
| `MCP-03` | P1 | MEDIUM | MCP | `mcp.js:173,179-197` | Omits `notifications/initialized`; no HTTP `404` session reset; stateless re-init loop; `mcpSessionId` updated before `!res.ok` | `BE-4`, `XC-4` |
| `MCP-04` | P1 | MEDIUM | MCP | `mcp.js:150-161` | SSE parser breaks on multi-line `data:`, ignores JSON-RPC `id`, case-sensitive `content-type` | `BE-4`, `XC-4`, `BE-6` |
| `MCP-05` | P1 | MEDIUM | OAuth | `mcp.js:29,98-106,120-125` | `pendingPkce` lacks TTL expiry, memory cap, & browser cookie binding (login CSRF) | `BE-4`, `XC-1`, `BE-6` |
| `MCP-06` | P1 | MEDIUM | OAuth | `mcp.js:35-42,84,145,182-184,302-311` | Stores `refreshToken` never used; HTTP `401` leaves header `mode: 'live'` while calls fail | `BE-4`, `XC-4`, `XC-3` |
| `MCP-07` | P1 | MEDIUM | OAuth | `mcp.js:92-93,100-106,131,143-147` | Unvalidated `reg.client_id`/`tokens.access_token`; concurrent DCR race; `pendingPkce` deleted before token fetch | `BE-4`, `BE-6` |
| `MCP-08` | P1 | LOW | MCP / OAuth | `mcp.js:14-22,48-75,90,141,183,193,231,275`, `index.js:208-210` | Missing RFC 8414 `https:`/`issuer` checks, logout/`DELETE`, `result.isError`, `String(code)` coercion, raw upstream errors, whitespace env token, dead mocks | `BE-4`, `BE-1`, `XC-1`, `XC-4` |
| `API-07` | P1 | MEDIUM | API | `index.js:193-204`, `App.jsx:239` | `/oauth/:server/start` returns `502` JSON for invalid `:server` & strands browser on raw JSON on error | `BE-1`, `FE-2`, `XC-7`, `XC-3` |
| `API-08` | P1 | MEDIUM | API | `index.js:18,234-241` | No `SIGTERM`/`SIGINT` graceful shutdown, `EADDRINUSE` handler, or `PORT` validation | `BE-1` |
| `API-09` | P1 | LOW | API / Security | `index.js` | `X-Powered-By: Express` enabled; missing `nosniff`, `DENY`, `no-referrer`, CSP; `rateLimit` absent | `BE-1`, `XC-1`, `XC-8` |
| `API-10` | P1 | LOW | API | `index.js:75,86-88,226-232`, `planner.js:37-80` | Accepts JSON arrays/`Number("")`/`null`/booleans; masks 500 as 400; checks `distDir` not `index.html`; default asset cache | `BE-1`, `BE-2`, `XC-8` |
| `PLN-03` | P1 | MEDIUM | Planner | `planner.js:19-35,311-327,329-330` | Tight budgets exceed cap (`overBudgetReason` absent); `parseMinutes` silent `13:00` fallback; midnight wrap lacks `(prev day)` | `BE-2`, `FE-2`, `BE-6`, `XC-8` |
| `PLN-04` | P1 | MEDIUM | Planner | `planner.js:201-204,222,356-367` | Unguarded `pool.length === 0`; `maxBoxesPerSlot` unused; `imCart.items` skipped in allergen check | `BE-2`, `BE-3`, `BE-6`, `XC-3` |
| `PLN-05` | P1 | LOW | Planner | `planner.js:157-180,203,211-217,249,404` | IM line GST vs rounded bill drift (`±0.4`/`₹1`); 80→81 fee cliff; `ceil`/`ceil` +2 box skew; UTC date vs IST | `BE-2`, `XC-3`, `FE-4` |
| `CAT-02` | P1 | HIGH | Catalog / GST | `catalog.js:247-313` | All 6 Instamart SKUs use pre-Sep 2025 GST slabs / wrong HSN (`4823` areca/cups!) *(resync deck if changed)* | `BE-3` |
| `CAT-03` | P1 | MEDIUM | Catalog / Invoice | `planner.js:426-427` | Hardcoded IM `hsnSac` omits `4419` and displays dropped HSNs when `fullIm === false` | `FE-4`, `BE-3`, `XC-5` |
| `CAT-04` | P1 | MEDIUM | Catalog | `catalog.js:255-260` | `Paper Boat 200 ml` priced ₹12/unit ex-GST (~50–70% below typical ₹25–₹40 MRP) | `BE-3` |
| `CAT-05` | P1 | MEDIUM | Catalog | `catalog.js:55-225,268-276` | Brownie/butter chicken/snack allergen ambiguity; 0 dairy-free non-veg & 0 dairy+gluten-free boxes | `BE-3` |
| `CAT-06` | P2 | LOW | Catalog | `catalog.js:50-236,242-255,281`, `mcp.js:223,265-272` | Synthetic GSTINs fail mod-36 check digit; IM store lacks `fssai`; no `premium` preset; 1×250 ml water light; sim quirks | `BE-3` |
| `FE-01` | P1 | HIGH | Frontend | `main.jsx:6-10`, `App.jsx:102,131-136,152,169-174` | No `ErrorBoundary`; all 4 `fetch()` parse JSON before `res.ok`; `handleDisconnect` unhandled rejection & false notice | `XC-7`, `FE-1`, `FE-2` |
| `FE-02` | P1 | HIGH | Frontend | `App.jsx:66,93-119,143-167,287-298`, `main.jsx:7` | Overlapping `generatePlan` & `handleApprove` races; double-submit; out-of-order dual approval clobber; StrictMode double `POST /api/plan` | `FE-1`, `XC-7` |
| `FE-03` | P1 | HIGH | Frontend | `App.jsx:788-805,853` | Delivery fee waiver label says `≥ ₹5K` on combined cart, but math waives **per restaurant** (`₹118` fee on `₹9,834`) | `FE-2`, `XC-5` |
| `FE-04` | P1 | MEDIUM | Frontend | `App.jsx:95,126-129,138,307-316` | `?oauthError` wiped on mount; stale `notice` after re-plan; no dismiss button; error & notice overlap | `FE-1`, `FE-2`, `XC-7` |
| `FE-05` | P1 | MEDIUM | Frontend | `App.jsx:188-189,588-609` | Over-budget bar clamps IM to `0%` width and desyncs legend swatch | `FE-2`, `XC-6` |
| `FE-06` | P1 | MEDIUM | Frontend | `App.jsx:414-425,450-460,517-518`, `InvoicePack.jsx:49` | `budgetPerHead` `Number('')=0` & no client validation; stuck loading screen on mount error; blank Tab 2 / empty `<select>` | `FE-1`, `XC-7` |
| `FE-07` | P1 | MEDIUM | Frontend | `App.jsx:45-52,109,163,294-297,488-499,691-711` | IM lines omit `unitPrice`; no Modify/Re-plan CTA; off-screen approve error; silent `includesSnackCrates: false`; no over-cap/stale-form notice; preset click stays on Tab 2; stale prompt | `FE-2`, `XC-6` |
| `FE-08` | P2 | LOW | Frontend | `App.jsx:21,82-84,123-125,160,212,285,363-460,827,849` | `IM MCP` naming, `?connected=` allowlist, header flash, GST note, `"1 boxes"`, slider `step="5"`, stale `eventName`, `maxLength={600}`, unused `React` imports, dup `inr`/state | `FE-1`, `FE-2`, `XC-7`, `XC-6` |
| `TD-03` | P1 | MEDIUM | TraceDrawer | `TraceDrawer.jsx:21-34,54-66,82-123` | Missing `Escape` key close, dialog/filter/accordion ARIA, body scroll lock, & focus trap/return | `FE-3`, `FE-6` |
| `TD-04` | P2 | LOW | TraceDrawer | `TraceDrawer.jsx:17,19,63,70-73,106-121` | `expanded` not reset on new plan; no Expand/Collapse All; `12 ms` wraps; `<pre>` scroll vs wrap; misleading empty copy; `timestamp` hidden; privacy note | `FE-3`, `XC-7`, `FE-5` |
| `INV-02` | P1 | MEDIUM | InvoicePack | `InvoicePack.jsx:38-45` | CSV formula injection (CWE-1236, latent); missing UTF-8 BOM (breaks em dashes in Excel); synchronous `URL.revokeObjectURL` + detached `<a>` | `FE-4`, `XC-1`, `XC-7` |
| `INV-03` | P2 | LOW | InvoicePack | `InvoicePack.jsx:4,11-38,139-205` | Decimal inconsistency (`.5` vs `.toFixed(2)` vs integer); CSV omits `Order ID`/FSSAI/metadata/Totals row; LF vs CRLF; `null`→`"null"`; filename sanitization | `FE-4` |
| `CSS-01` | P0 | HIGH | Styling / A11y | `App.jsx:684,757`, `styles.css:15` | 3 WCAG AA contrast failures (`3.48:1`, `4.25:1`, `4.34:1` / `3.86:1`) | `FE-5`, `FE-6` |
| `CSS-02` | P1 | MEDIUM | Styling / Print | `styles.css:30-32,39-43`, `InvoicePack.jsx:192-200` | Print drops badge fills without borders; `html` gradient remains | `FE-5`, `FE-4` |
| `CSS-03` | P1 | MEDIUM | Styling / Fonts | `index.html:10` | `JetBrains Mono` omits `700` (faux bold on prices/slots); missing `&display=swap`; unused faces loaded | `FE-5`, `XC-7` |
| `CSS-04` | P1 | MEDIUM | Responsive | `App.jsx:195,319,370,521,670,762`, `InvoicePack.jsx:100` | Mobile 375px: tab bar & cart headers lack `flex-wrap`/`min-w-0`; `grid-cols-2` cramps inputs/KPIs; sticky header too tall | `FE-5` |
| `CSS-05` | P1 | MEDIUM | Styling / A11y | `App.jsx:40,364`, `styles.css` | `outline-none` suppresses forced-colors focus rings; no focus ring on `INPUT_CLS` | `FE-5`, `FE-6` |
| `CSS-06` | P2 | LOW | Styling | `index.html:4-13`, `styles.css`, `App.jsx`, `InvoicePack.jsx` | Missing favicon/meta description/theme-color, `prefers-reduced-motion`, `.no-merge-rule` `text-center`, `gap-3`/`shrink-0`, Phase 2 pill radius, hex tokens, soft borders, `tr` print break | `FE-5`, `FE-6` |
| `A11Y-01` | P1 | HIGH | Accessibility | `App.jsx:358-460` | All 7 form controls lack `htmlFor`/`id`/`aria-label`/`aria-describedby`/`aria-valuetext` | `FE-6` |
| `A11Y-02` | P1 | HIGH | Accessibility | `App.jsx:319-337,350-890` | Tab switcher lacks `role="tablist"`/`tab`/`tabpanel`, `aria-selected`, & arrow-key nav | `FE-6` |
| `A11Y-03` | P1 | HIGH | Accessibility | `App.jsx:464-480` | Allergy buttons wrapped in invalid `<label>` and lack `aria-pressed` | `FE-6` |
| `A11Y-04` | P1 | HIGH | Accessibility | `App.jsx:45-52,307-316,485-519` | Dynamic errors, notices, loading, & approval confirmations lack `role="alert"`/`role="status"`/`aria-busy` | `FE-6` |
| `A11Y-05` | P1 | MEDIUM | Accessibility | `App.jsx:284-302,588-599,815-823`, `InvoicePack.jsx:226`, `App.jsx:339` | Missing `sr-only` on Veg/Non-Veg shapes, `role="progressbar"` on budget bar, `aria-pressed` on presets, focusable disabled Phase 2 explanations | `FE-6`, `FE-2`, `XC-6` |
| `A11Y-06` | P2 | LOW | Accessibility | `App.jsx`, `InvoicePack.jsx`, `TraceDrawer.jsx` | Lucide icons lack `aria-hidden="true"`; `h3` section heading/skip link; invoice `<caption>`/`scope="col"`; `tabIndex={0}` scroll regions; `type="button"`/`<form>` | `FE-6` |
| `CFG-03` | P1 | MEDIUM | Build / Dev | `vite.config.js:12` | `changeOrigin: true` rewrites dev OAuth `redirect_uri` from `:5173` to `:3001` | `XC-2` |
| `CFG-04` | P1 | MEDIUM | Build / Dev | `scripts/dev.mjs:3-25` | Orphan grandchild processes, ignores `code === 0`/`null`, misses spawn `error`, Express-before-Vite race | `XC-2` |
| `CFG-05` | P2 | LOW | Build / Config | `package.json`, `client/package.json`, `vite.config.js`, `index.js` | Missing `"engines": { "node": ">=24" }`, Tailwind in `dependencies`, hardcoded `:3001`, no `preview.proxy`, excluded `AGENT.md` dead links, root `"type": "module"` | `XC-2`, `XC-7`, `XC-3` |
| `TEST-01` | P1 | HIGH | Testing | `package.json:13`, `index.js:234`, `planner.test.js` | Only 5 weak tests on `planner.js`; 0 tests on `catalog`/`mcp`/`gemini`/`index`; `app` not exported; hardcoded test path | `BE-6` |
| `DEMO-04` | P1 | LOW | Docs / Video | `DEMO_AND_FACTS.md:63-68` | Step 6 confuses top-bar pill vs Tab 2 card title; missing simulated-invoice spoken cue; minor label paraphrases | `XC-5` |
| `DOC-01` | P2 | LOW | Docs Drift | `ARCHITECTURE.md`, `README.md`, `SWIGGY_MCP_CONTRACT.md` | Various doc-vs-code drifts (detailed table in Section 11) | `XC-3`, `XC-4`, `XC-5` |

---

## 1. Honesty & Live-vs-Simulated Guardrails (`HON-*`)

### `HON-01` · P0 · HIGH — Trace Drawer heading falsely says `"Live"` when simulated
- **Found by:** `XC-6`, `FE-3`, `FE-2`, `XC-5`, `XC-4`
- **Location:** `client/src/components/TraceDrawer.jsx:38` (compare header button `client/src/App.jsx:253`)
- **Problem:** Heading unconditionally renders `"Live MCP JSON-RPC Trace"` even when 100% of entries have `mode: 'simulated'`. Violates `AGENT.md:12` & `DEMO_AND_FACTS.md:54`.
- **Fix:** Rename heading to `MCP JSON-RPC Trace` and add a live badge summary (e.g., `{liveCount} live · {simCount} sim` or `Simulated` / `Mixed` / `Live` computed from `trace`).
- **Verify:** In offline mode, drawer heading must not contain `"Live"` unless at least one entry has `mode === 'live'`.

### `HON-02` · P0 · HIGH — Invoice simulated disclaimer hidden in mixed mode & contradicted by `invoicePack.note`
- **Found by:** `XC-6`, `FE-4`, `FE-2`, `XC-5`, `XC-3`
- **Location:** `client/src/components/InvoicePack.jsx:50,78,199,208-211`; `server/planner.js:418,435,457`; `server/catalog.js:50,81,112,143,174,205,234`
- **Problem:**
  1. `isAllSim` checks `food !== 'live' && im !== 'live'`, so connecting *either* server hides `"Simulated GSTINs (connect live Swiggy MCP for real tax invoices)"`.
  2. `buildInvoicePack()` **never** fetches real GSTINs/FSSAI/invoice numbers from Swiggy MCP — it always uses hardcoded `catalog.js` placeholders.
  3. `server/planner.js:457` unconditionally sets `note: 'Two separate Swiggy-issued tax invoice streams (Food MCP + Instamart MCP), collated into one reimbursement pack for college accounts.'`
  4. Row status (`InvoicePack.jsx:199`) renders `Confirmed · ${inv.orderId}` and CSV exports `Approved` with zero `Simulated` indicator.
- **Fix:**
  1. Always display `"Simulated reimbursement preview — synthetic GSTINs & invoice numbers, not a valid GST tax invoice issued by Swiggy"` (header/footer + print PDF + CSV header/note) until real invoice retrieval is implemented.
  2. Change `isAllSim` to `anySim = food !== 'live' || im !== 'live'` (or track per-invoice `mode`).
  3. Include `mode` (`simulated` / `simulated-fallback` / `live`) in each invoice object, row pill (`InvoicePack.jsx:199`), and CSV export.
  4. Reword `server/planner.js:457` to clarify it is a collated preview with synthetic GSTINs/invoice numbers.

### `HON-03` · P0 · HIGH — `simulated-fallback` checkout renders green `Confirmed` & hides failure
- **Found by:** `FE-2`, `FE-3`, `XC-5`, `XC-4`, `BE-4`
- **Location:** `client/src/App.jsx:45-52,157-161`; `client/src/components/TraceDrawer.jsx:96-104`; `server/mcp.js:249,285,306-311`; `server/index.js:115-123,165-171`
- **Problem:** When live OAuth is connected and `place_food_order` / `checkout` fails, `mcp.js` catches the error, sets `mode: 'simulated-fallback'`, and still returns `status: 'ORDER_CONFIRMED'` with a fake `SWG-*` ID. `ApprovePanel` (`App.jsx:46-50`) shows green `CheckCircle2`, toast (`App.jsx:157-161`) omits mode and `fallbackError`, and `TraceDrawer` (`TraceDrawer.jsx:97-104`) styles `simulated-fallback` identically to `simulated`.
- **Fix:**
  - In `ApprovePanel`: render `mode === 'simulated-fallback'` with `bg-warn-bg text-warn-ink` + `AlertTriangle`, show `"Simulated fallback (live checkout failed)"`, and display `trace?.[0]?.response?.fallbackError` (sanitized/truncated).
  - In `handleApprove` toast: include `(${json.approval.mode})` and warn if `simulated-fallback`.
  - In `TraceDrawer`: add distinct amber badge styling for `entry.mode === 'simulated-fallback'`.
  - Consider rejecting `approved: true` (or marking `status: 'SIMULATED_FALLBACK'`) on `server/index.js:116,166` when `mode === 'simulated-fallback'` on a live session so users never think a real order was placed.

### `HON-04` · P0 · HIGH — Header stays `Gemini: Live` after fallback; `!computed || !staged` returns `aiMode: 'gemini-live'`
- **Found by:** `XC-6`, `BE-5`, `BE-6`, `XC-3`, `XC-4`
- **Location:** `client/src/App.jsx:212-220`; `server/gemini.js:288-296`
- **Problem:**
  1. Header pill evaluates `health?.gemini?.configured` (key present), staying green `Gemini: Live` even when the latest plan fell back on 401/429/500/timeout.
  2. When Gemini's 6-turn loop ends without both `computed && staged`, `gemini.js:288-291` executes `runDeterministicPipeline()` yet line `296` still returns `aiMode: 'gemini-live'`.
- **Fix:** Track `let fallbackUsed = false` in `server/gemini.js:288-296` and return `aiMode: 'deterministic-fallback'` (or `'gemini-partial-fallback'`) with an accurate `aiMessage` + trace entry. In `App.jsx:212-220`, drive the pill from `data?.aiMode === 'gemini-live'` once a plan has loaded (using `health?.gemini?.configured` only before first response).

### `HON-05` · P0 · HIGH — Live MCP checkout silently fabricates `SWG-FD-*` / `SWG-IM-*` order IDs
- **Found by:** `BE-1`, `XC-3`
- **Location:** `server/index.js:118-120,168`
- **Problem:** If a live `mcp.swiggy.com` call returns standard MCP `{ content: [...] }` without top-level `orderIds`/`orderId`, `index.js` falls back to synthetic `SWG-FD-*` / `SWG-IM-*` while still reporting `mode: 'live'`.
- **Fix:** Only generate synthetic `SWG-FD-*`/`SWG-IM-*` IDs when `mode !== 'live'`. For `mode === 'live'`, parse the real MCP `content[]` payload or return `orderIds: null` / `orderId: null` with a warning flag.

### `HON-06` · P0 · HIGH — `addressId` never resolved from `get_addresses`
- **Found by:** `XC-4`
- **Location:** `server/gemini.js:75-87,166,215-218`; `server/index.js:103,156`; `docs/SWIGGY_MCP_CONTRACT.md:57`
- **Problem:** `runDeterministicPipeline()` calls `get_addresses` and discards the result; `gemini-live` never calls `get_addresses` at all. Simulated `addr_campus_*` IDs from `catalog.js` are sent directly to live MCP calls (`search_restaurants`, `search_products`, `place_food_order`, `checkout`).
- **Fix:** In simulated mode, keep `addr_campus_*` and update `SWIGGY_MCP_CONTRACT.md:57` honestly. In live mode, call `get_addresses` on each connected server first, match/expose real returned `addressId`s, and map selection explicitly (or block live checkout if no real `addressId` is selected).

---

## 2. Backend — Express API & Security (`API-*`, `SEC-*`)

### `API-01` · P0 · HIGH — No Express error middleware (HTML stack-trace leak verified live)
- **Found by:** `BE-1`, `XC-8`
- **Location:** `server/index.js:21` (missing error handler before line `234`)
- **Evidence (`XC-8`):** `POST /api/plan` with `{bad` returns **`400 text/html`** exposing full `SyntaxError` stack trace and absolute path (`/Users/harshitraj/OpenSource/swiggy/server/node_modules/...`). `app.get('env')` defaults to `'development'` because `NODE_ENV` is unset.
- **Fix:** Add Express 5 error middleware right before `app.listen(...)`:
  ```js
  app.use((err, _req, res, _next) => {
    const status = Number.isInteger(err.status) ? err.status : 500;
    const message = status >= 500 ? 'Internal server error.' : err.message || 'Bad request.';
    res.status(status).json({ error: message });
  });
  ```

### `API-02` · P0 · HIGH — SPA catch-all swallows unknown `GET /api/*` with `200 text/html`
- **Found by:** `BE-1`, `XC-2`, `XC-8`
- **Location:** `server/index.js:226-232`
- **Evidence (`XC-8`):** `GET /api/nope` and `GET /api/oauth/status` return `200 OK` with `index.html`.
- **Fix:** Add `app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));` right before `if (fs.existsSync(distDir))`. Also log a warning if `client/dist/index.html` is absent.

### `API-03` · P0 · HIGH — Truthy check on `humanConfirmed` and `usePrompt`
- **Found by:** `BE-6`, `BE-1`, `XC-3`, `XC-4`
- **Location:** `server/index.js:75,94,147`; `server/gemini.js:130`
- **Problem:** `!req.body?.humanConfirmed` accepts `"false"`, `"no"`, `1`, `{}`, `[]`. Same for `usePrompt: "false"`.
- **Fix:** Change lines `94` & `147` to `if (req.body?.humanConfirmed !== true)` and pass `{ usePrompt: usePrompt === true }`.

### `API-04` · P0 · HIGH — No idempotency guard, approves over-budget plans, async `currentSession` race
- **Found by:** `BE-1`, `XC-1`, `XC-8`, `FE-1`
- **Location:** `server/index.js:77-80,92-190`
- **Evidence (`XC-8`):** Approving Food and Instamart succeeded with `200 Approved` on an over-budget plan (`budgetCap: 7500, grandTotal: 16545, varianceFromBudget: -9045`). Calling approve twice invokes `place_food_order`/`checkout` twice and grows `currentSession.trace` unboundedly. A concurrent `POST /api/plan` during `await callMcpTool(...)` lets the old approval overwrite the new plan's session.
- **Fix:**
  - Snapshot `const sessionRef = currentSession;` before `await`; only mutate back if `currentSession === sessionRef` (else return `409`).
  - Add per-server in-flight lock + return `409 Conflict` if `sessionRef.approvals[server]?.approved` is already true for this plan.
  - Cap `trace` length (e.g., last 200 entries).
  - For over-budget plans (`!plan.withinBudget`), require an extra explicit field (e.g., `overBudgetConfirmed: true`) or show a warning in both API and UI.

### `API-05` · P0 · HIGH — All-interface bind (`::`) + unauthenticated mutation / CSRF endpoints
- **Found by:** `BE-1`, `XC-1`
- **Location:** `server/index.js:73,92,145,193,217-224,234`
- **Problem:** `app.listen(PORT)` binds all interfaces by default, exposing unauthenticated `/api/plan`, `/api/cart/*/approve`, and `/api/oauth/:server/disconnect` on shared LAN/Wi-Fi. `POST /api/oauth/:server/disconnect` and `POST /api/plan` succeed without `Content-Type: application/json`, enabling cross-site simple HTML `<form method="POST">` CSRF. `GET /api/oauth/:server/start` mutates server state.
- **Fix:** Default `const HOST = process.env.HOST || '127.0.0.1'; app.listen(PORT, HOST, ...)`. (Align `vite.config.js` proxy target to `http://127.0.0.1:3001` if needed for macOS `localhost`→`::1`.) Add `Origin`/`Sec-Fetch-Site` validation on state-changing routes. Require real auth + CSRF tokens before any multi-user deployment.

### `API-06` · P0 · HIGH — Untrusted `Host`/`req.protocol` in OAuth `redirect_uri` + permanent DCR `clientId` cache
- **Found by:** `BE-1`, `BE-4`, `XC-1`, `XC-2`
- **Location:** `server/index.js:196`; `server/mcp.js:77-94`
- **Problem:** `redirectUri` is built from `req.protocol` and `req.get('host')`. Without `trust proxy`, HTTPS proxies downgrade `req.protocol` to `http`. A spoofed `Host` header on the first `/start` poisons cached `sessions[server].clientId` with an attacker `redirect_uri` until restart; switching hosts/ports causes permanent `redirect_uri_mismatch`.
- **Fix:** Build `redirectUri` from a validated env var (`OAUTH_REDIRECT_BASE_URL` or server base URL, defaulting to `http://localhost:${PORT}` in prod / `:5173` in dev with `changeOrigin: false` — see `CFG-02`, `CFG-03`). Store `registeredRedirectUri` alongside `clientId` and re-register if it changes.

### `API-07` · P1 · MEDIUM — `/api/oauth/:server/start` returns `502` JSON for invalid `:server` and strands browser on error
- **Found by:** `BE-1`, `FE-2`, `XC-7`, `XC-3`
- **Location:** `server/index.js:193-204`; `client/src/App.jsx:239`
- **Problem:** Unknown `:server` throws in `mcp.js:71` and is caught as `502` (not `400`, inconsistent with `/disconnect`). Because `App.jsx:239` uses `<a href="/api/oauth/${srv}/start">`, discovery/DCR failures dump raw JSON in the browser tab.
- **Fix:** Validate `server` upfront (`400` JSON); on upstream failure redirect to normalized `/?oauthError=...` (using `new URL('/', appBaseUrl)` so trailing `/` never produces `//?connected=...`).

### `API-08` · P1 · MEDIUM — No graceful shutdown, `EADDRINUSE` handling, or `PORT` validation
- **Found by:** `BE-1`
- **Location:** `server/index.js:18,234-241`
- **Fix:** Validate `PORT` is integer `1..65535`; store `const httpServer = app.listen(...)`; handle `httpServer.on('error', ...)` (`EADDRINUSE` clean exit 1); handle `SIGTERM`/`SIGINT` calling `httpServer.close(() => process.exit(0))` with a short force-exit timer.

### `API-09` · P1 · LOW — `X-Powered-By: Express` enabled & missing security headers / rate limiting
- **Found by:** `BE-1`, `XC-1`, `XC-8`
- **Location:** `server/index.js`
- **Fix:** Add `app.disable('x-powered-by')` and middleware setting `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and CSP (allowing `fonts.googleapis.com` & `fonts.gstatic.com`). Add per-IP rate limiting before any public deployment.

### `API-10` · P1 · LOW — Minor request/static edge cases
- **Found by:** `BE-1`, `BE-2`, `XC-8`
- **Location:** `server/index.js:75,86-88,226-232`; `server/planner.js:37-80`
- **Issues:**
  - `express.json()` `strict: true` allows JSON arrays (`[]`), which destructure silently to `DEFAULT_PRESET` (`200`). Reject `!req.body || Array.isArray(req.body) || typeof req.body !== 'object'`.
  - `index.js:86-88` returns HTTP `400` for every exception from `orchestrateConciergePlan`, masking unexpected `500`s. Use a typed validation error (or `err.status = 400`) in `validateEventInput`.
  - Check `fs.existsSync(path.join(distDir, 'index.html'))` rather than just `distDir`. Add `maxAge: '1y', immutable: true` for `/assets/*` (keep `no-cache` for `index.html`).

### `SEC-01` · P1 · HIGH — Raw 1 MB `req.body.prompt` reaches `parsePromptFallback` & Gemini before validation
- **Found by:** `XC-1`, `BE-5`
- **Location:** `server/index.js:21`; `server/gemini.js:130,158`; `server/planner.js:78`
- **Problem:** `express.json({ limit: '1mb' })` lets up to 1 MB of arbitrary text (or non-string JSON) into `prompt`, hitting `parsePromptFallback` and Gemini Turn 0 before `validateEventInput()` truncates to 600 chars.
- **Fix:** Lower `express.json({ limit: '16kb' })`. Validate/sanitize/slice `prompt` (`typeof p === 'string' ? p.trim().slice(0, 600) : ''`) and call `validateEventInput(baseInput)` at the top of `orchestrateConciergePlan()`.

### `SEC-02` · P1 · PROD-BLOCKER (Multi-user only) — Global singleton session & token state
- **Found by:** `XC-1`, `BE-4`
- **Location:** `server/index.js:23-28`; `server/mcp.js:12-27`
- **Context:** Acceptable for a single-organiser localhost demo (already noted in `server/index.js:23`). **Critical blocker** if ever hosted for multiple concurrent users (everyone shares live Swiggy bearer tokens, addresses, carts, approvals, and traces).
- **Fix before multi-user hosting:** Key `sessions` and `currentSession` by authenticated server-side session ID with `HttpOnly; SameSite=Lax; Secure` cookie (backed by Redis/SQLite).

---

## 3. Swiggy MCP Client & OAuth 2.1 (`MCP-*`)

### `MCP-01` · P0 · HIGH — Unvalidated `:server` key lookup on plain objects (`__proto__` corruption)
- **Found by:** `BE-4`, `XC-1`
- **Location:** `server/mcp.js:4-7,12-27,49-56,71,77,93,122,144-147,164,296`; `server/index.js:195,210,219`
- **Problem:** `MCP_ENDPOINTS` and `sessions` are plain objects checked with truthiness. `POST /api/oauth/__proto__/disconnect` replaces `sessions`'s prototype; `GET /api/oauth/__proto__/start` writes onto `Object.prototype` (same class for `constructor`/`toString`).
- **Fix:** Add `function assertServer(server) { if (!Object.hasOwn(MCP_ENDPOINTS, server)) throw new Error(\`Unknown MCP server: ${server}\`); }` and call it at the top of `startOAuthFlow`, `completeOAuthFlow`, `disconnectMcp`, and `callMcpTool` (or switch to `Map`).

### `MCP-02` · P1 · MEDIUM — Missing `fetch()` timeouts & open SSE `res.text()` hang
- **Found by:** `BE-4`, `XC-1`, `BE-6`
- **Location:** `server/mcp.js:64,78,135,174,185`
- **Fix:** Pass `signal: AbortSignal.timeout(10_000)` on every `fetch()`. For `text/event-stream`, read chunks incrementally with `res.body.getReader()` and stop as soon as the JSON-RPC event matching `id` arrives.

### `MCP-03` · P1 · MEDIUM — Incomplete MCP Streamable HTTP (`2025-03-26`) lifecycle
- **Found by:** `BE-4`, `XC-4`
- **Location:** `server/mcp.js:173,179-197`
- **Problems:**
  - Never sends `{ jsonrpc: '2.0', method: 'notifications/initialized' }` after `initialize`.
  - Never clears `mcpSessionId` & retries on HTTP `404` (session expired).
  - Checks `if (sessions[server].mcpSessionId) return;` — re-initializes on every call for stateless servers.
  - Updates `sess.mcpSessionId` at `:179-180` *before* checking `if (!res.ok)`.
- **Fix:** Track `initialized: boolean` separately; send `notifications/initialized` (no `id`) once; save `mcp-session-id` only when `res.ok`; on HTTP `404` reset session and retry once.

### `MCP-04` · P1 · MEDIUM — SSE parser breaks on multi-line `data:` & ignores JSON-RPC `id`
- **Found by:** `BE-4`, `XC-4`, `BE-6`
- **Location:** `server/mcp.js:150-161`
- **Problem:** Only parses `dataLines[dataLines.length - 1]`, breaking on multi-line JSON events or trailing `[DONE]`/notifications. `contentType?.includes(...)` is case-sensitive.
- **Fix:** Lowercase `contentType`, split blocks on `/\r?\n\r?\n/`, join each block's `data:` lines with `\n` (stripping one optional leading space), JSON-parse valid events, and return the object where `msg.id === expectedId`.

### `MCP-05` · P1 · MEDIUM — `pendingPkce` lacks TTL expiry, memory cap & cookie binding
- **Found by:** `BE-4`, `XC-1`, `BE-6`
- **Location:** `server/mcp.js:29,98-106,120-125`
- **Problem:** `createdAt` is saved at `:105` but never checked (error says `"Invalid or expired"`), abandoned flows leak memory indefinitely, and `state` is not bound to an `HttpOnly; SameSite=Lax` cookie (login CSRF if exposed beyond localhost).
- **Fix:** Prune entries older than 10 min and cap map size (e.g., 100); enforce TTL in `completeOAuthFlow`; bind `state` to a short-lived `HttpOnly; SameSite=Lax` cookie if hosted.

### `MCP-06` · P1 · MEDIUM — Unused `refreshToken` & silent HTTP `401` status lie
- **Found by:** `BE-4`, `XC-4`, `XC-3`
- **Location:** `server/mcp.js:35-42,84,145,182-184,302-311`
- **Problem:** DCR requests `'refresh_token'` and `completeOAuthFlow` saves `tokens.refresh_token`, but `tokenEndpoint` is discarded and no refresh grant exists. On HTTP `401`, `accessToken` remains set, so `getMcpStatus()` keeps reporting `mode: 'live', connected: true` while every call fails.
- **Fix:** Either implement single-retry `grant_type=refresh_token` (persisting `tokenEndpoint`), or clear `accessToken`/`mcpSessionId`/`initialized`/`connectedAt` on `401` so header status truthfully reverts to `simulated` (and stop storing `refreshToken` until used).

### `MCP-07` · P1 · MEDIUM — Unvalidated DCR/token fields, concurrent DCR race & early state deletion
- **Found by:** `BE-4`, `BE-6`
- **Location:** `server/mcp.js:92-93,100-106,125,131,143-147`
- **Problem:** Doesn't assert non-empty strings for `reg.client_id` or `tokens.access_token` (HTTP `200` error without `access_token` still redirects `/?connected=<server>`). `completeOAuthFlow` reads live `sessions[server].clientId` instead of snapshotting it inside `pendingPkce` (concurrent `/start` breaks first flow). `pendingPkce.delete(state)` deletes before checking token `res.ok` (fine for anti-replay, just ensure `typeof code === 'string'` is checked *first* so missing `code` doesn't burn valid `state`).
- **Fix:** Assert `typeof reg.client_id === 'string' && reg.client_id`, `typeof tokens.access_token === 'string' && tokens.access_token`, and store `clientId` inside each `pendingPkce` entry.

### `MCP-08` · P1 · LOW — Discovery validation, disconnect cleanup, query coercion & minor hygiene
- **Found by:** `BE-4`, `BE-1`, `XC-1`, `XC-4`
- **Items:**
  - `server/mcp.js:63-75`: Verify discovered `authorization_endpoint`, `registration_endpoint`, and `token_endpoint` use `https:` (and expected Swiggy hostname allowlist; check `meta.issuer === OAUTH_ORIGIN` when present).
  - `server/mcp.js:48-57`: Delete `pendingPkce` entries for `server` on disconnect; best-effort call `/auth/logout` and MCP HTTP `DELETE` when wired live.
  - `server/index.js:208-210`: Validate `typeof code === 'string' && code.length > 0 && typeof state === 'string' && state.length > 0` instead of `String(code)`/`String(state)` (missing params become `"undefined"`!).
  - `server/mcp.js:90,141,183`: Truncate/sanitize raw upstream `await res.text()` (e.g., `.slice(0, 200)`).
  - `server/mcp.js:14-22`: Use `?.trim() || null` for `SWIGGY_*_ACCESS_TOKEN` env vars (whitespace-only evaluates truthy).
  - `server/mcp.js:193`: Surface MCP tool-level `result.isError === true` instead of treating as normal success.
  - `server/mcp.js:231,275`: Remove or document dead mock cases (`get_food_cart`, `get_cart`).
  - `server/mcp.js:121`: Optional `crypto.timingSafeEqual` on state comparison.
  - `server/gemini.js:81,216`: Strip local-catalog `tier` before calling live `search_restaurants` (or document as prototype-only).

---

## 4. Gemini AI & Tool-Calling (`AI-*`)

### `AI-01` · P1 · HIGH — Gemini can overwrite explicit structured inputs & clear `allergies`
- **Found by:** `BE-5`, `XC-1`
- **Location:** `server/gemini.js:157-168,220`
- **Problem:** Sends `baseInput.prompt` even when `usePrompt === false`, then runs `computePlan({ ...baseInput, ...(call.args || {}) })`. Hallucinations or prompt injection inside `prompt`/live MCP responses can silently alter `headcount`, `budgetPerHead`, `vegPercent`, `campusDropPoint`, or wipe `allergies: []`.
- **Fix:** When `usePrompt === false`, omit `prompt` from Gemini input and lock `compute_deterministic_plan` to `baseInput` (ignore `call.args` overrides). When `usePrompt === true`, merge only non-empty fields and prevent clearing user-selected `allergies` without explicit confirmation. Add a data-only trust boundary instruction in `systemText`.

### `AI-02` · P1 · HIGH — No HTTP timeout on Gemini `fetch()` (6-turn loop)
- **Found by:** `BE-5`, `XC-1`, `BE-6`
- **Location:** `server/gemini.js:179-193`
- **Fix:** Add `signal: AbortSignal.timeout(15_000)` to `fetch(url, ...)`.

### `AI-03` · P1 · MEDIUM — Ignored `blockReason` / `finishReason` & unsafe `contents.push(modelContent)`
- **Found by:** `BE-5`, `BE-6`
- **Location:** `server/gemini.js:197-209,288-301`
- **Problem:** Pushes `undefined` onto `contents` if `data.candidates?.[0]?.content` is missing; ignores `promptFeedback.blockReason` and `finishReason` (`SAFETY`, `RECITATION`, `MALFORMED_FUNCTION_CALL`, `MAX_TOKENS`); returns free-form `aiMessage` prose unverified against deterministic totals. *(Paired with `HON-04`.)*
- **Fix:** Guard `if (!modelContent?.parts?.length)`, check `blockReason`/`finishReason`, fall back cleanly with `aiMode: 'deterministic-fallback'` and a `gemini` trace entry explaining why. Optionally keep a deterministic summary line beside/after Gemini prose.

### `AI-04` · P1 · MEDIUM — Tool ordering/staleness bug, unchecked `confirmSeparateCarts`, unvalidated search args
- **Found by:** `BE-5`, `XC-4`
- **Location:** `server/gemini.js:215-266`
- **Problems:**
  - `compute_deterministic_plan` never resets `staged = false`, so parallel `[stage_dual_carts, compute_deterministic_plan]` or re-computing after staging leaves carts stale.
  - `stage_dual_carts` never checks `call.args?.confirmSeparateCarts === true`.
  - `swiggy_food_search` / `swiggy_im_search` forward raw `call.args` straight to `callMcpTool`.
- **Fix:** Reset `staged = false` on compute; process `compute_deterministic_plan` before `stage_dual_carts` in parallel batches; reject `confirmSeparateCarts !== true`; pick only allowlisted keys (`addressId`, `query`, and strip `tier` for live MCP).

### `AI-05` · P1 · MEDIUM — Deprecated `temperature: 0.1` sent to `gemini-3.5-flash-lite`
- **Found by:** `XC-4`
- **Location:** `server/gemini.js:191`
- **Fix:** Remove `generationConfig: { temperature: 0.1 }` (deprecated/silently ignored on `gemini-3.5-flash-lite`; future models may return HTTP `400`), or note it in `SWIGGY_MCP_CONTRACT.md`.

### `AI-06` · P1 · MEDIUM — Unredacted upstream error body in `aiError` & missing Gemini error trace entry
- **Found by:** `BE-5`, `BE-1`, `XC-1`
- **Location:** `server/gemini.js:194-196,302-312`
- **Problem:** Throws full `await res.text()` and exposes it in HTTP response `aiError` (plus first 120 chars in `aiMessage`). `catch` appends full fallback pipeline trace onto partial failed-turn entries without recording a `server: 'gemini'` error event.
- **Fix:** Parse JSON `error?.message` (else truncate raw text to ~200 chars), strip any occurrence of `apiKey`, clear or label prior partial trace entries, and push a `{ server: 'gemini', mode: 'fallback', method: 'generateContent', error: safeErr, ... }` entry.

### `AI-07` · P1 · LOW — `functionCall.id`, non-object `functionResponse`, and `thought: true` filtering
- **Found by:** `BE-5`
- **Location:** `server/gemini.js:202,204-208,283`
- **Fix:** Echo `...(call.id ? { id: call.id } : {})` inside `functionResponse`; wrap non-plain-object `output` as `{ result: output }`; filter `finalText` with `.filter((p) => p.text && !p.thought)`.

### `AI-08` · P1 · LOW — Minor Gemini hygiene
- **Found by:** `BE-5`, `FE-3`, `XC-4`
- **Location:** `server/gemini.js:4,8,45-57,132,274,280`
- **Items:** Trim `GEMINI_MODEL` & `GEMINI_API_KEY`; add `description`s to tool schema params (specify `"24-hour HH:MM"` for `targetTime`, bounds, valid `addressId`s); catch `computePlan` validation errors inside the tool branch and return `{ error: err.message }` to Gemini; log full `/v1beta/models/${GEMINI_MODEL}:generateContent` in trace `endpoint`; measure per-tool `durationMs` separately from LLM `fetch`.

---

## 5. Deterministic Planner & Math (`PLN-*`)

### `PLN-01` · P0 · HIGH — `parsePromptFallback` truncates 5-digit INR totals by 10× (verified live HTTP `400`)
- **Found by:** `BE-2`, `BE-6`, `XC-8`
- **Location:** `server/planner.js:91-99`
- **Evidence:** Regex `(?:₹|rs\.?|inr)\s*(\d{2,4})` ignores commas, `k`, and 5+ digits:
  - `"150 people ₹30000 total budget"` → matches `3000` → `3000/150 = 20` → **HTTP `400`** (`Budget per head must be between ₹50 and ₹1,000.`).
  - `"30 people ₹50000 total"` → `5000/30 = 167` (10× error).
  - `"150 people ₹30,000 total"` / `"₹20k total"` / `"₹1,800 total"` → silently ignored (`200`).
  - `"150 people ₹2000/head"` → silently ignored instead of raising bounds error.
- **Fix:** Match `(\d[\d,]*(?:\.\d+)?)\s*(k)?`, strip commas, multiply by `1000` for `k`, prefer explicit per-head matches (`/head`, `per person`, `each`) over `total` matches, and avoid silently hiding out-of-range explicit per-head values.

### `PLN-02` · P0 · HIGH — `parsePromptFallback` misses built-in preset wording & false-matches substrings
- **Found by:** `BE-2`, `BE-6`, `XC-8`
- **Location:** `server/planner.js:88,101-109,116-139`
- **Evidence:**
  - `:88` `\s*` misses hyphens — `"150-person event"` (in Preset 1!) leaves `headcount` unchanged; `\b(\d{2,3})` skips 4-digit headcounts (`"1000 people"` stays `150` instead of clamping to `300`).
  - `:134-135` omits `'nut'` and `'eggs'` — `"nut-free"` (in Preset 2!) returns `[]` (or leaks `DEFAULT_PRESET.allergies: ['peanuts']`!); `"peanuts-free"` matches both `peanuts` and `nuts` → `['peanuts', 'nuts']`.
  - `:101-109` misses `"veg only"`, `"all non-veg"`, `"100% non-veg"`, `"70% non-veg"`, `"80:20 non-veg"`, and bare `"70:30"`.
  - `:116` lacks trailing `\b` and grabs first match — `"at 100 main gate before 1:00 PM"` parses `10:00`; `"at 12 tables before 1:30 pm"` parses `12:00`; `"noon"` / `"midnight"` unmatched.
  - `:128` `text.includes('sac')` matches `"transaction fee ₹150"` → `addr_campus_sac_lawn`.
  - `:139` leaks `baseInput.allergies` (`['peanuts']`) when a prompt mentions no allergies.
- **Fix:** Use `[\s-]*` and `\d{2,4}` clamped on headcount; add `\b`-bounded allergy synonyms normalizing `'nut'→'nuts'`, `'eggs'→'egg'` without double-matching `'peanuts'` against `'nuts'`; only inherit allergies if prompt didn't explicitly describe diet; add missing veg/non-veg regexes; prefer `:`/`am|pm` time matches + `noon`/`midnight` + `\b`; change to `/\bsac\b/`.

### `PLN-03` · P1 · MEDIUM — Over-budget fallback reason, silent input coercions & midnight wrap
- **Found by:** `BE-2`, `FE-2`, `BE-6`, `XC-8`
- **Location:** `server/planner.js:19-35,38-52,311-327,329-330`
- **Issues:**
  - Minimum viable floor (`value` + `fullIm: false`) is `₹4,138` (`hc=30, 0% veg`), `₹16,545` (`hc=150, 70% veg`), `₹36,195` (`hc=300, 0% veg`, vs `₹15,000` cap at `₹50/head`). Handled safely with `withinBudget: false`, but lacks an explicit `overBudgetReason` string.
  - `vegPercent: ""` coerces via `Number("") === 0` (silently becomes 100% non-veg!); `null` triggers `??` defaulting to `DEFAULT_PRESET`; `campusDropPoint: "nonexistent"` silently falls back to `CAMPUS_ADDRESSES[0]`.
  - `parseMinutes()` silently returns `13:00` for `'24:00'`, `'25:99'`, `'bad'`, and `'1:30 PM'`.
  - `formatSlot()` wraps `"00:15"` → IM `11:15 PM`, Food `12:00 AM`, Break `12:15 AM` with no `(prev day)` / `dayOffset: -1`.
- **Fix:** Reject empty/whitespace strings, `null`, and booleans for numeric fields; validate or parse 12-hour `AM/PM` in `parseMinutes()`; add `overBudgetReason` when `!withinBudget`; add `dayOffset` / `(prev day)` when `totalMinutes < 0`.

### `PLN-04` · P1 · MEDIUM — Latent `pool.length === 0`, unused `maxBoxesPerSlot`, skipped IM allergens
- **Found by:** `BE-2`, `BE-3`, `BE-6`, `XC-3`
- **Location:** `server/planner.js:201-204,222,356-367`
- **Fix:** Guard `if (!pool.length) throw new Error(...)`; enforce `maxBoxesPerSlot` (or document safe ceiling for 300); extend allergen warning loop at `:356` to check `imCart.items` too.

### `PLN-05` · P1 · LOW — Minor rounding, fee cliff, 2-box skew & UTC date
- **Found by:** `BE-2`, `XC-3`, `FE-4`
- **Location:** `server/planner.js:157-180,203,211-217,249,404`
- **Items:**
  - IM line `gstAmount` uses `round2` while `bill.gst` uses `roundRupee` (up to `₹0.40` vs unrounded sum, `₹1` vs rounded line sum) — document whole-rupee invoice GST rounding or switch to `round2`.
  - `value` 70% veg delivery-fee cliff: `hc=80` (1 rest, `₹6,728`) = `₹0` delivery vs `hc=81` (2 rest, `₹3,443` + `₹3,484`) = `₹118` delivery (`+₹330` for 1 extra meal). Document clearly as per-kitchen waiver (`FE-03`).
  - `chosen[0]` gets `ceil`/`ceil` for both veg & non-veg (+2 box skew when both odd, e.g., `41V/41NV` → `42` vs `40`). Change `nonVeg` to `floor` on `pool[0]` and `ceil` on `pool[1]`.
  - `buildInvoicePack` uses UTC date (`new Date().toISOString().slice(0, 10)`), lagging IST between `00:00–05:30 IST`. Format in `Asia/Kolkata`.

---

## 6. Catalog & Domain Realism (`CAT-*`)

### `CAT-01` · P0 · HIGH — Peanut & sesame allergen omission inside flagship `"peanut-free"` preset
- **Found by:** `BE-3`
- **Location:** `server/catalog.js:119-123` (used by `DEFAULT_PRESET`, `server/planner.js:9,13`)
- **Problem:** `Spice Route Kitchen`'s `mi_srk_veg_01` (`Paneer Dum Biryani + Mirchi Ka Salan Box`) lists `allergens: ['dairy']` only. Traditional Hyderabadi *Mirchi Ka Salan* uses roasted **peanut & sesame paste** — directly contradicting the default `"peanut-free"` Hackathon preset (53 veg boxes ordered, 0 warnings emitted!).
- **Fix (zero price change):** Rename accompaniment to a peanut/sesame-free side (e.g., `Paneer Dum Biryani + Mint Raita & Gravy Box`, `allergens: ['dairy']`) — OR add `'peanuts', 'sesame'` to `allergens` (and adjust default preset if you want it warning-free).

### `CAT-02` · P1 · HIGH — Outdated / incorrect Indian GST 2.0 rates & HSN codes on all 6 Instamart SKUs
- **Found by:** `BE-3` (verified via web search against India's 56th GST Council rationalizations effective **Sep 22, 2025**)
- **Location:** `server/catalog.js:247-248,260-261,273-274,286-287,299-300,312-313`
- **Warning:** Changing these changes preset grand totals & GST totals! **Only update if simultaneously re-syncing `docs/DEMO_AND_FACTS.md`, `AGENT.md`, Slide 3, and golden tests.**

| SKU (`catalog.js`) | Current HSN / GST | Post-Sep 2025 Slab |
| :--- | :--- | :--- |
| `sku_bisleri_250_48` (`:247-248`) | `2201` / `18%` | `2201` / **5%** (packaged drinking water) |
| `sku_paperboat_200_30` (`:260-261`) | `2202` / `12%` | `2202` / **5%** (non-carbonated fruit drink; carbonated = 40%) |
| `sku_snack_crate_25` (`:273-274`) | `2106` / `12%` | `2106` / **5%** (packaged namkeen; note chips may be `1905`) |
| `sku_areca_plates_50` (`:286-287`) | `4823` / `12%` | `4602` / **5%** (or Nil/Exempt for unworked handmade leaf plates) |
| `sku_paper_cups_100` (`:299-300`) | `4823` / `12%` | `4823` / **18%** (incorrect in *both* pre- and post-2025 eras!) |
| `sku_eco_cutlery_100` (`:312-313`) | `4419` / `12%` | `4419` / **5%** (wooden tableware; bundled napkins = `4818`) |

### `CAT-03` · P1 · MEDIUM — Hardcoded Instamart `hsnSac` omits `4419` & shows dropped HSNs
- **Found by:** `FE-4`, `BE-3`, `XC-5`
- **Location:** `server/planner.js:426-427`
- **Problem:** Hardcoded `'2201 / 2202 / 2106 / 4823'` omits `4419` (`sku_eco_cutlery_100`, included in every cart) and keeps `2202 / 2106` when `fullIm === false` drops juice & snacks.
- **Fix:** Derive dynamically: `[...new Set(imCart.items.map((i) => i.hsn))].join(' / ')` and update category GST range label to match actual item slabs.

### `CAT-04` · P1 · MEDIUM — `Paper Boat 200 ml` unit price unrealistically low (~50–70% below MRP)
- **Found by:** `BE-3`
- **Location:** `server/catalog.js:255-260`
- **Evidence:** `₹360 / 30 = ₹12.00/unit ex-GST` (`₹13.44` incl. 12% GST). Real 200 ml pouches retail around `₹25–₹40`.
- **Fix:** Relabel to `Assorted Fruit Drinks 150 ml (Pack of 30)` (matching mini Swing-tier MRP without changing math), OR adjust price to ~`₹750–₹900` and re-sync deck/docs.

### `CAT-05` · P1 · MEDIUM — Ambiguous allergen tags & missing dietary-free variants
- **Found by:** `BE-3`
- **Location:** `server/catalog.js:55-225,268-276`
- **Issues:** `mi_dcb_veg_01`/`mi_dcb_nv_01` brownies don't clarify `"eggless"` (NV slaw may contain egg mayo); `mi_bme_nv_01` Butter Chicken omits `'nuts'` (cashew gravy common); `sku_snack_crate_25` masala variants commonly contain dairy/soy/gluten traces; catalog has **0** dairy-free non-veg boxes and **0** dairy+gluten-free boxes.
- **Fix:** Clarify `"eggless"` / `"cashew-free"` / `"plain salted"` in descriptions (or update `allergens`), and surface a brief UI note about limited simulated dietary variants.

### `CAT-06` · P2 · LOW — Low-priority catalog & mock quirks
- **Found by:** `BE-3`
- **Items:** All 7 synthetic GSTINs fail mod-36 check digit (`catalog.js:50,81,112,143,174,205,234`); `INSTAMART_DARK_STORE` lacks synthetic `fssai` (`:230-236`); none of the 3 presets showcase `premium` tier; 1×250 ml water bottle/person is light for a full-day hackathon (areca plates also redundant unless labeled for snacks); `server/mcp.js:223` (`get_restaurant_menu`) silently falls back to `FOOD_RESTAURANTS[0]`; `search_products` (`mcp.js:265-272`) ignores `args.query` and drops `stock`/`gstRate`/`hsn`/`allergens`; cosmetic ID/name mismatch `rest_south_spice_02` vs `Annapurna Express Kitchen` (`catalog.js:73-74`).

---

## 7. Frontend State, Dual Cart UX & Runtime (`FE-*`, `DEMO-*`)

### `FE-01` · P1 · HIGH — No `ErrorBoundary`, unsafe `res.json()`, & broken `handleDisconnect`
- **Found by:** `XC-7`, `FE-1`, `FE-2`
- **Location:** `client/src/main.jsx:6-10`; `client/src/App.jsx:102-103,131-136,152-153,169-174`
- **Problem:** Any render error (e.g., `/api/preset` returning 500 JSON → `presets = [undefined]` → `p.eventType` crash) whitescreens the app. All 4 `fetch()` calls parse JSON before checking `res.ok` (502 HTML gives raw `SyntaxError`). `handleDisconnect` lacks `try/catch`, `res.ok`, and busy state — HTTP errors leave `health` `Live` yet show `"Disconnected ... reverted to simulated mode."`.
- **Fix:** Wrap `<App />` in a small class-based `ErrorBoundary` in `main.jsx`; add a shared `fetchJson(url, opts)` helper checking `res.ok` & `content-type`; filter falsy presets; wrap `handleDisconnect` in `try/catch` with per-server disconnecting state.

### `FE-02` · P1 · HIGH — Race conditions, double-submit, out-of-order approval clobber & StrictMode double `POST`
- **Found by:** `FE-1`, `XC-7`
- **Location:** `client/src/App.jsx:66,93-119,121-141,143-156,287-298,486-500`; `client/src/main.jsx:7`
- **Problems:**
  - `generatePlan` has no `AbortController` or request-ID counter; preset buttons aren't `disabled={loading}`; slow old response overwrites newer `data`/`trace`/`approvals`/`form` and clears `loading` early.
  - `ApprovePanel` isn't disabled during `loading`, and plan/preset buttons aren't disabled during `approving`.
  - Rapid double-click before re-render sends duplicate checkout calls (no `useRef` guard).
  - Concurrent `handleApprove('food')` + `handleApprove('im')` replace full `approvals` & `invoicePack` objects (late response reverts the other cart to Draft).
  - React 18 StrictMode double-runs mount `useEffect`, firing 2× `POST /api/plan` (2× live Gemini billing!).
  - No `AbortSignal.timeout(...)` on any client `fetch()`.
- **Fix:** Track `planReqIdRef` + `AbortController` ref in `generatePlan` (and abort/cancel in `useEffect` cleanup); add `approveInFlightRef` keyed by `server`; merge `setApprovals((prev) => ({ ...prev, [server]: json.approval }))` (and update matching invoice row); disable presets during `loading` and `ApprovePanel` during `loading`; disable plan/preset buttons while approving.

### `FE-03` · P1 · HIGH — Misleading Food delivery waiver label & hidden per-restaurant breakdown
- **Found by:** `FE-2`, `XC-5`
- **Location:** `client/src/App.jsx:788-805,853` (math: `server/planner.js:249`)
- **Problem:** `planner.js:249` waives ₹59 delivery **per restaurant** when that restaurant's subtotal `>= ₹5,000`, yet `App.jsx:853` says `"Delivery Fee (CAMPUSBULK waiver ≥ ₹5K)"`. At `115` ppl @ `₹140`, combined subtotal is `₹9,834` (`₹4,871` + `₹4,963`) and the UI shows `"waiver ≥ ₹5K"` next to **`₹118`**.
- **Fix:** Change label to `"Delivery Fee (simulated CAMPUSBULK, waived ≥ ₹5K / kitchen)"` and add a 1-line sub-row inside each restaurant card showing `Subtotal · Packaging · 5% GST · Delivery`.

### `FE-04` · P1 · MEDIUM — `?oauthError` wiped on mount; stale `notice` banner; no dismiss
- **Found by:** `FE-1`, `FE-2`, `XC-7`
- **Location:** `client/src/App.jsx:95,126-129,138,307-316`
- **Fix:** Pass `{ clearError: false }` on initial mount `generatePlan` call; clear `notice` at the start of `generatePlan` (except mount OAuth notice); clear opposite banner when appropriate and add dismiss buttons.

### `FE-05` · P1 · MEDIUM — Over-budget bar hides Instamart (`0%`) & desyncs legend
- **Found by:** `FE-2`, `XC-6`
- **Location:** `client/src/App.jsx:188-189,588-609`
- **Evidence:** At `150 @ ₹50` (`₹7,500` cap, Food `₹13,951`, IM `₹2,594`), `foodWidth = 100%` and **`imWidth = 0%`**. At `150 @ ₹100`, Food turns `bg-nonveg` while legend stays `bg-burgundy-900`.
- **Fix:** When `grandTotal > budgetCap`, scale segments to `grandTotal` and draw a vertical cap marker at `(budgetCap / grandTotal) * 100%` with an `"Over cap"` badge.

### `FE-06` · P1 · MEDIUM — Empty/invalid inputs & blank error/loading states
- **Found by:** `FE-1`, `XC-7`
- **Location:** `client/src/App.jsx:414-425,450-460,517-518`; `client/src/components/InvoicePack.jsx:49`
- **Issues:** Clearing `budgetPerHead` yields `Number('') === 0` trapped in the controlled input (no client-side 50–1000 validation before round-trip 400); initial mount failure leaves `"Loading signature hackathon plan..."` forever; Tab 2 renders blank if `!invoicePack`; Campus Drop Point `<select>` is blank when `addresses` is empty.
- **Fix:** Allow temporary `''` string while typing and validate `[50, 1000]` inline / on blur; branch `!plan` on `error` vs `loading` with a Retry button; show empty/error placeholder in Tab 2 and `<select>`.

### `FE-07` · P1 · MEDIUM — Dual-cart & workflow friction
- **Found by:** `FE-2`, `XC-6`
- **Location:** `client/src/App.jsx:45-52,109,163,294-297,488-499,691-711,742-758,865-882`
- **Items:**
  - IM cart lines (`:704-711`) omit `item.unitPrice` (`₹220`) — display `${item.quantity} ${item.unitLabel} × ${inr(item.unitPrice)} (${item.unitsCovered} units)`.
  - Pre-click `ApprovePanel` lacks `SIMULATED` / `LIVE` indicator; add a badge/tag inside `ApprovePanel`.
  - No `"Modify / Re-plan"` link after approval, and re-planning silently wipes both approvals (warn or confirm when either cart is already approved).
  - `handleApprove` errors render off-screen at top of `<main>` (`:307`) — add inline `approveError[server]` inside `ApprovePanel`.
  - Silent drop of juice/snacks when `plan.includesSnackCrates === false` — show compact amber note.
  - No over-budget warning inside `ApprovePanel` when `!plan.withinBudget`.
  - No stale-form hint when inputs differ from `plan.input` (or prompt doesn't match sliders, `:109`).
  - Clicking a preset while on Tab 2 doesn't switch `setActiveTab('plan')` (`:294-297`).
  - Label `"Update Deterministic Plan"` (`:488`) still invokes Gemini when `GEMINI_API_KEY` is configured — clarify label or disable Gemini when `usePrompt === false`.

### `FE-08` · P2 · LOW — Minor frontend hygiene & copy polish
- **Found by:** `FE-1`, `FE-2`, `XC-7`, `XC-6`
- Map `{ food: 'Food', im: 'Instamart' }` instead of `IM MCP` (`App.jsx:123-125,157-161,173`); allow-list `?connected=` to `['food', 'im']`; mirror separation reminder on Food toast when IM unapproved.
- Show `Checking...` instead of flashing `Sim` / `Gemini: Fallback` before `/api/health` resolves (`App.jsx:212-246`), with plain-English OAuth 2.1 + PKCE tooltip on `Connect`.
- Food GST line (`App.jsx:849`): clarify `(on food + packaging)`. IM bill: show CGST/SGST split & `≥ ₹999` free-delivery note.
- Fix `"1 boxes"` pluralization (`App.jsx:827`); add spinner & disable checkbox while `approving` (`App.jsx:55-69`); guard `approvals.food?.orderIds?.join(', ')` (`:160`).
- Use `step="1"` on sliders (`App.jsx:399-407,435-443`); add `maxLength={600}` on `<textarea>` (`:363-368`); clear/update `eventName` when `eventType` changes (`:373-383`, and allow editing `eventName` if desired); key presets by `${p.eventType}-${p.headcount}` (`:285`); match `active` across full preset fields; use functional `setForm((prev) => ...)`; remove unused default `React` imports (`App.jsx`, `InvoicePack.jsx`, `TraceDrawer.jsx`); consolidate duplicated `inr()` helper and duplicated `trace`/`approvals` state; add `online`/`offline` listeners if desired.

### `DEMO-01` · P0 · HIGH — Hero misses campus pain & "Why Swiggy?"; jargon density
- **Found by:** `XC-6`
- **Location:** `client/src/App.jsx:264-277,514,573,705-706,827`
- **Fix:** Add 1 crisp sentence in the hero referencing campus catering pain (phone calls, WhatsApp threads, UPI advances, scattered receipts) and Swiggy's 4-asset moat (restaurants + Instamart dark stores + riders + GST invoices). Rename `{plan.restaurantCount} + 1 Pod` → `{plan.restaurantCount} Kitchens + 1 Store`. Add a short subtitle explaining `STANDARD TIER` auto-tiering and make the Tab 1 `Phase 2 Club Credit` pill explain `"stops UPI cash-fronting"` visibly (not hover-only `title`). Optionally soften/hide raw IDs (`spinId`/`menuItemId`) on summary lines or style subtly.

### `DEMO-02` · P0 · HIGH — Silent `"no peanuts"` check & missing `'sesame'` chip
- **Found by:** `XC-6`, `XC-5`, `FE-1`, `XC-3`
- **Location:** `client/src/App.jsx:22,630-637,808-834`
- **Fix:** Render a green/info confirmation strip when `form.allergies.length > 0 && warnings.length === 0` (`"✓ 0 mock-catalog matches for ${form.allergies.join(', ')} — verify live kitchen allergens before dispatch"`). Add `'sesame'` to `ALLERGY_OPTIONS` (`App.jsx:22`). Surface `item.allergens` tags on meal-box rows (`App.jsx:826-828`).

### `DEMO-03` · P0 · HIGH — Missing post-approval `"Aha!"` handoff & GST `<tfoot>` Totals row
- **Found by:** `XC-6`, `FE-4`
- **Location:** `client/src/App.jsx:884`; `client/src/components/InvoicePack.jsx:204`
- **Fix:** Below the dual carts, when both `approvals.im?.approved && approvals.food?.approved`, render a crisp completion banner with **`View Collated Invoice Pack →`** (`setActiveTab('invoices')`). Add a bold `<tfoot>` Totals row in `InvoicePack.jsx:204` summing Taxable, CGST, SGST, Fees, and Grand Total (`₹28,475`).

---

## 8. TraceDrawer (`TD-*`) & InvoicePack / Export (`INV-*`)

### `TD-01` · P0 · HIGH — Expanded trace cards shrink & clip instead of scrolling
- **Found by:** `FE-3`
- **Location:** `client/src/components/TraceDrawer.jsx:68,79`
- **Problem:** Flex column container (`overflow-y-auto`) holds cards with `overflow-hidden` and no `shrink-0`. Expanding 2–3 entries compresses card heights and clips JSON content instead of scrolling.
- **Fix:** Add `shrink-0` to line `79` (or replace flex column with a block + `space-y-2.5`).

### `TD-02` · P0 · HIGH — Duplicate `entry.id` collision (`food-1`, `im-1`)
- **Found by:** `FE-3`, `FE-1`, `XC-7`
- **Location:** `server/mcp.js:317`; `server/gemini.js:272`; `server/index.js:98,151`; `client/src/components/TraceDrawer.jsx:76,80`
- **Fix:** Generate `id: crypto.randomUUID()` in `server/mcp.js:317` and `server/gemini.js:272` (eliminates React duplicate-key warnings, coupled accordions, and stale `expanded` matches across plan resets).

### `TD-03` · P1 · MEDIUM — Missing `Escape` key close, dialog/control ARIA & scroll lock
- **Found by:** `FE-3`, `FE-6`
- **Location:** `client/src/components/TraceDrawer.jsx:21-34,54-66,82-123`
- **Fix:** Add `Escape` `keydown` listener while `open`, switch `<aside>` to `role="dialog" aria-modal="true" aria-labelledby="trace-drawer-title"`, add `id` on `<h2>`, lock background scroll (`inert` on `<header>`/`<main>`), move focus in on open and restore to trigger ref on close, add `role="group" aria-label` + `aria-pressed` on filter buttons, and add `aria-expanded` + `aria-controls` on accordion toggles.

### `TD-04` · P2 · LOW — Demo UX & observability polish
- **Found by:** `FE-3`, `XC-7`, `FE-5`
- Reset `expanded` when trace resets; add `Expand All / Collapse All` toggle; add `whitespace-nowrap shrink-0` on duration (`:106`) and `shrink-0` on chevron (`:87`); use `whitespace-pre-wrap break-words` on `<pre>` (`:111`); add `trace = []` default prop & safe `JSON.stringify` helper; render `timestamp`; align `FOOD`/`IM`/`GEMINI` badge copy with filter chips; fix misleading empty-state copy (`:70-73` says `"stream"` and ignores Gemini filter); note live `get_addresses` privacy before public screen recording.

### `INV-01` · P0 · HIGH — Print PDF clips 9-column table & prints active banners / `html` gradient
- **Found by:** `FE-5`, `FE-4`
- **Location:** `client/src/components/InvoicePack.jsx:144-205`; `client/src/styles.css:30-32,39-43`; `client/src/App.jsx:307-316`
- **Fix:**
  1. Add `print:hidden` to `error` & `notice` banners (`App.jsx:308,313`).
  2. Add `print:overflow-visible` to table wrapper (`InvoicePack.jsx:144`) and compact print cell styles (`print:text-[10px] print:px-1.5 print:py-1.5`).
  3. Add `@page { size: landscape; margin: 12mm; }` and `html, body { background: #fff !important; }` inside `@media print` (`styles.css:39-43`).

### `INV-02` · P1 · MEDIUM — CSV injection (CWE-1236), missing UTF-8 BOM & sync `revokeObjectURL`
- **Found by:** `FE-4`, `XC-1`, `XC-7`
- **Location:** `client/src/components/InvoicePack.jsx:38-45`
- **Fix:**
  ```js
  const csvCell = (v) => {
    const raw = v == null ? '' : String(v);
    const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoicePack.packId.replace(/[^a-zA-Z0-9_-]/g, '_')}-reimbursement.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  ```

### `INV-03` · P2 · LOW — Decimal formatting, CSV parity & CRLF
- **Found by:** `FE-4`
- Standardize INR formatting (`minimumFractionDigits: 2` for CGST/SGST/per-head or uniformly, fixing `₹262.5` vs `₹189.83` vs `₹10,492`).
- Add `Mode`, `Order ID`, `FSSAI`, event metadata header/cols, and matching `Totals` row to CSV; join with `\r\n`.

---

## 9. Styling, Responsive 375px & Accessibility (`CSS-*`, `A11Y-*`)

### `CSS-01` · P0 · HIGH — Three WCAG 2.1 AA normal-text contrast failures (`< 4.5:1`)
- **Found by:** `FE-5`, `FE-6`
- **Fix:**
  1. `client/src/App.jsx:757` (white on `#e36224` = **3.48:1**): change `from-[#c84b14] to-[#e36224]` → `from-[#b84210] to-[#c84b14]` (`5.49:1` → `4.70:1`).
  2. `client/src/App.jsx:684` (`#c84b14` on `#fff1e9` = **4.25:1**): use `text-[#a83c0f]` (`5.73:1`) or darken `--color-im` to `#b84210` (`4.97:1`).
  3. `client/src/styles.css:15` (`--color-ink-subtle: #8b6f78` on `#fef9fa` = **4.34:1**, on `#f9e9ee` = **3.86:1**): change to `#785c65` (`5.73:1` / `5.09:1`).

### `CSS-02` · P1 · MEDIUM — Print status badges lose fills
- **Found by:** `FE-5`, `FE-4`
- **Location:** `client/src/components/InvoicePack.jsx:192-200`
- **Fix:** Add `print:border print:border-veg/40` / `print:border-warn-ink/40` so badges remain legible when browser background graphics are off.

### `CSS-03` · P1 · MEDIUM — Google Fonts omits `JetBrains Mono` 700 & `display=swap`
- **Found by:** `FE-5`, `XC-7`
- **Location:** `client/index.html:10`
- **Fix:** Replace family query with `family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=JetBrains+Mono:wght@400;500;600;700&family=Playfair+Display:wght@700&display=swap` (eliminates faux bold on 10 price/slot elements and trims unused `DM Sans` italic & `Playfair` `600`).

### `CSS-04` · P1 · MEDIUM — Mobile 375px layout overflow/cramping & tall sticky header
- **Found by:** `FE-5`
- **Fixes:**
  - `App.jsx:195`: `sticky` → `md:sticky` (stops 3–4 row header consuming 25–30% viewport height).
  - `App.jsx:319`: `inline-flex` → `flex flex-wrap sm:inline-flex`.
  - `App.jsx:370,521` & `InvoicePack.jsx:100`: `grid-cols-2` → `grid-cols-1 sm:grid-cols-2` (keep `lg:grid-cols-4` on `InvoicePack.jsx:100`).
  - `App.jsx:40`: add `min-w-0 w-full` to `INPUT_CLS`.
  - `App.jsx:670-688,762-780`: add `flex-wrap` on cart headers and `min-w-0 break-all` on endpoint badges.

### `CSS-05` · P1 · MEDIUM — `outline-none` hides forced-colors focus rings
- **Found by:** `FE-5`, `FE-6`
- **Location:** `client/src/App.jsx:40,364`
- **Fix:** Replace `outline-none` with `outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy-700` and add `focus:ring-3 focus:ring-burgundy-700/10` on `INPUT_CLS`.

### `CSS-06` · P2 · LOW — Minor visual/HTML polish
- **Found by:** `FE-5`, `FE-6`
- Add inline SVG favicon, `<meta name="description">`, and `<meta name="theme-color" content="#5b1228">` (`client/index.html`).
- Add `@media (prefers-reduced-motion: reduce)` rule (`styles.css`).
- Add `text-center` on `.no-merge-rule` (`App.jsx:661-666`); `gap-3` + `shrink-0` on bill rows (`App.jsx:717-735,840-858`) and `whitespace-nowrap shrink-0` on restaurant totals (`:804`); `rounded-xl sm:rounded-full text-left` on Phase 2 pill (`App.jsx:339-346`); promote hard-coded hex colors to `@theme`; deepen input border (`border-rose-strong`); move `print:break-inside-avoid` to `tr` (`InvoicePack.jsx:68`).

### `A11Y-01` · P1 · HIGH — 7 Organiser Brief controls lack programmatic labels
- **Found by:** `FE-6`
- **Location:** `client/src/App.jsx:358-460`
- **Fix:** Pair `id`/`htmlFor` on Event Type, Target Meal Break, Headcount, Budget / Head, Veg / Non-Veg Split, Campus Drop Point; add `aria-label` (or `<label>`) on `<textarea>`; connect hints/computed readouts via `aria-describedby`; add `aria-valuetext` on both range sliders.

### `A11Y-02` · P1 · HIGH — Tab switcher missing WAI-ARIA Tabs semantics
- **Found by:** `FE-6`
- **Location:** `client/src/App.jsx:319-337,350-890`
- **Fix:** Add `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`, roving `tabIndex`, `ArrowLeft`/`ArrowRight`/`Home`/`End` handlers, and `role="tabpanel"` + `aria-labelledby` on panes.

### `A11Y-03` · P1 · HIGH — Allergy buttons inside invalid `<label>` & missing `aria-pressed`
- **Found by:** `FE-6`
- **Location:** `client/src/App.jsx:464-480`
- **Fix:** Replace `<label>` wrapper with `<fieldset><legend>...</legend>` and add `aria-pressed={form.allergies.includes(a)}` on each button.

### `A11Y-04` · P1 · HIGH — Missing `aria-live` / `role="alert"` / `role="status"` / `aria-busy`
- **Found by:** `FE-6`
- **Location:** `client/src/App.jsx:45-52,307-316,485-519`
- **Fix:** `role="alert"` on error banner, `role="status"` on notice banner & `ApprovePanel` confirmation, `aria-busy={loading}` on plan section, polite status announcement on plan update.

### `A11Y-05` · P1 · MEDIUM — Missing AT text on Veg/Non-Veg shapes, `progressbar`, `aria-pressed` & tooltip access
- **Found by:** `FE-6`, `FE-2`, `XC-6`
- **Locations & fixes:**
  - `App.jsx:815-823`: add `role="img" aria-label="Veg"` / `"Non-veg"` (or `sr-only` text).
  - `App.jsx:588-599`: add `role="progressbar" aria-label="Budget allocation" aria-valuemin={0} aria-valuemax={plan.budgetCap} aria-valuenow={plan.grandTotal}` + `aria-valuetext`.
  - `App.jsx:284-302`: add `aria-pressed` on preset buttons.
  - `App.jsx:339-346`, `InvoicePack.jsx:226-233`: expose roadmap explanation visibly (not disabled-only `title` tooltip).

### `A11Y-06` · P2 · LOW — Remaining semantics polish
- **Found by:** `FE-6`
- Add `aria-hidden="true"` on decorative `lucide-react` icons (verified `v0.475.0` does **not** add it automatically); add skip-to-main link before `<header>`; add `<h2>` heading above dual carts (`App.jsx:668`) + `aria-label` on `<section>`s; add `<caption>` & `scope="col"` on invoice table (`InvoicePack.jsx:145-157`); add `tabIndex={0}` on horizontal scroll wrappers (`InvoicePack.jsx:144`, `TraceDrawer.jsx:111`); add explicit `type="button"` (and optional `<form onSubmit>` on brief).

---

## 10. Build, Config & Tests (`CFG-*`, `TEST-*`)

### `CFG-01` · P0 · HIGH — `.env.example` is gitignored & untracked
- **Found by:** `XC-2`, `XC-6`, `XC-1`
- **Location:** `.gitignore:5` (commit `d330bd2`); `README.md:24,61,75`
- **Fix:** Remove `.env.example` from `.gitignore` and re-track the secret-free template so `cp .env.example .env` works on fresh clones.

### `CFG-02` · P0 · HIGH — `APP_BASE_URL` defaults to `:5173` (breaks prod `:3001` OAuth)
- **Found by:** `XC-2`, `BE-1`
- **Location:** `server/index.js:19`; `.env.example:7`
- **Fix:** Redirect to relative `/?connected=...` / `/?oauthError=...` when `APP_BASE_URL` is unset (or default to `http://localhost:${PORT}` when `client/dist/index.html` exists). Leave `APP_BASE_URL` blank/commented in `.env.example`.

### `CFG-03` · P1 · MEDIUM — Vite proxy `changeOrigin: true` rewrites dev OAuth `redirect_uri`
- **Found by:** `XC-2`
- **Location:** `client/vite.config.js:12`
- **Fix:** Set `changeOrigin: false` so `Host: localhost:5173` reaches Express and dev OAuth callbacks proxy through `:5173`. Add `trust proxy` config if deployed behind TLS reverse proxy.

### `CFG-04` · P1 · MEDIUM — `scripts/dev.mjs` orphan grandchildren, exit handling & startup race
- **Found by:** `XC-2`
- **Location:** `scripts/dev.mjs:3-25`
- **Fix:** Guard shutdown re-entry; shut down on *any* child exit (`code === 0` or `null`, not just `code !== 0`); attach `p.on('error', ...)` handlers; on POSIX spawn with `detached: true` and kill `-p.pid` (on Windows `taskkill /pid <pid> /T /F`); poll `http://localhost:${PORT}/api/health` before spawning Vite (or add Retry button in `App.jsx`).

### `CFG-05` · P2 · LOW — Package & config polish
- **Found by:** `XC-2`, `XC-7`, `XC-3`
- Add `"engines": { "node": ">=24" }` to root, `client/`, and `server/` `package.json`.
- Move `@tailwindcss/vite` & `tailwindcss` from `dependencies` to `devDependencies` (`client/package.json:12,16`).
- Parameterize `vite.config.js` proxy target with `process.env.VITE_API_TARGET || http://localhost:${process.env.PORT || 3001}` (and add `preview.proxy` if using `vite preview`).
- Resolve dead `AGENT.md` links in tracked docs (either commit `AGENT.md` or drop links — currently ignored via `.git/info/exclude:8`).
- Optionally add `"type": "module"` to root `package.json`.

### `TEST-01` · P1 · HIGH — Expand tests beyond 5 weak `planner.js` checks
- **Found by:** `BE-6`
- **Location:** `package.json:13`; `server/index.js:234`; `server/planner.test.js:1-62`
- **Required changes:**
  1. Change `package.json:13` from `"node --test server/planner.test.js"` to `"node --test server/*.test.js"`.
  2. Export `app` (and gate `app.listen(...)` on direct execution via `import.meta.url`) in `server/index.js` so integration tests can mount it cleanly.
  3. Add tests for:
     - **Golden Preset 1–3 exact assertions:** `tier`, `foodTotal`, `instamartTotal`, `grandTotal`, `buffer`, `perHeadActual`, `utilizationPct`, `totalGst`, per-restaurant splits (`53V/23NV`, `52V/22NV`), `cgst + sgst === gst`, delivery-fee boundaries (`60` vs `61` value food; `hc=30, fullIm=false` IM), and `buildInvoicePack` Draft → partial → full approval transitions.
     - **Boundaries & extremes:** `headcount` `29/30/31/80/81/300/301`, `budgetPerHead` `49/50/125/1000/1001` (`fullIm: false`, `withinBudget: false`), `vegPercent` `-1/0/50/100/101`, `allergenWarnings` (`dairy`/`gluten`/`egg`/`soy`/`sesame`), midnight wrap (`00:00`, `00:30`, `23:59`, invalid `'25:99'`).
     - **`parsePromptFallback` regressions:** `₹30,000 total`, `₹30000 total`, `₹20k total`, `₹1,800 total`, `Rs. 15000 total`, `"150-person"`, `"nut-free"`, `"eggs-free"`, `"peanuts-free"`, `"80:20 non-veg"`, `"veg only"`, `"12:00 AM/PM"`, `"1000 people"`, `"transaction fee ₹150"`.
     - **Express HTTP contract:** `/api/health` (no secrets), `/api/preset`, `/api/plan` (`200`, `400`, malformed JSON returns JSON not HTML stack trace), `/api/nope` returns JSON `404`, `/api/cart/*/approve` rejects missing/`false`/`"false"` with `400` and duplicates with `409`, `/api/oauth/:server/{start,callback,disconnect}` rejects `__proto__`/`invalid` with `400`.
     - **MCP OAuth/PKCE & SSE (stubbed `fetch`):** `S256` challenge, cross-server & replayed `state` rejection, TTL expiry, multi-line SSE & `id` matching, `Mcp-Session-Id` + `notifications/initialized`, HTTP `404` re-init, HTTP `401` status revert, `simulated-fallback` on 500, `disconnectMcp` cleanup.
     - **Gemini loop (stubbed `fetch`):** no-key fallback, `usePrompt: false` lock, HTTP 500/timeout/empty `candidates`/6-turn exhaustion `aiMode` accuracy, `confirmSeparateCarts` check, `thought: true` filter.
     - **Catalog invariants:** unique IDs/GSTINs, `isVeg` tags, `allergens` arrays, `stock >= ceil(300/packSize)`, `maxBoxesPerSlot >= ceil(300/2)`, `OPEN` availability.

---

## 11. Docs Drift & Video Script Alignment (`DEMO-04`, `DOC-01`)

- **`DEMO-04` (`docs/DEMO_AND_FACTS.md:63-68`, `XC-5`):**
  - Step 6 says `"disabled **Club Credit / Treasurer Approval Link · Phase 2** roadmap card"` — that exact string is the top-bar **pill button** (`App.jsx:345`); the Tab 2 **card** (`InvoicePack.jsx:217-232`) is titled `Club Credit / Treasurer Approval Link` with badge `Phase 2/3 Roadmap` and button `Send to Treasurer (Preview)`.
  - Step 6 omits reminding the presenter to state the 3 invoices are **simulated / synthetic GSTINs**.
  - Minor paraphrases: Step 1 header is stacked across 2 lines (`App.jsx:203,206`); Step 2 dropdown appends `— Gate 2 Loading Bay...` (`App.jsx:457`); Step 3 slots are titled `Instamart MCP Drop` / `Food MCP Drop` / `Hackathon Break` (`App.jsx:614-627`); Step 5 buttons append totals (`· ₹6,895`, `· ₹21,580`).
- **`DOC-01` (`docs/ARCHITECTURE.md`, `README.md`, `docs/SWIGGY_MCP_CONTRACT.md`, `AGENT.md` — `XC-3`, `XC-4`, `XC-5`):**
  - `ARCHITECTURE.md:13` says `humanConfirmed: true` (matches once `API-03` is fixed).
  - `ARCHITECTURE.md:14` lists `parsePromptFallback()` "(without key)" — actually runs whenever `usePrompt && rawInput.prompt`, even with key (`gemini.js:129-130`).
  - `ARCHITECTURE.md:20` says `@media print` is in `InvoicePack.jsx` — actually in `client/src/styles.css:39-43` (and live invoices are never fetched).
  - `ARCHITECTURE.md:49-54` API table omits optional `?` on `POST /api/plan` body fields, `500` on approve routes, `400` on `/disconnect`, and `400` on `/start`.
  - `ARCHITECTURE.md:66` says `ceil`/`floor` on first kitchen — code does `ceil`/`ceil` (`planner.js:211-217`, fixed by `PLN-05`).
  - `ARCHITECTURE.md:74` says all totals `Math.round` — IM line items use `round2` (`planner.js:156-157,172`).
  - `ARCHITECTURE.md:80-85` Known Simplifications omits: unused `refreshToken`, unparsed live `content[]`, unenforced `maxBoxesPerSlot`/`stock`, no `fetch()` timeouts, unbounded `trace` growth, cached `clientId` bound to first `redirectUri`.
  - `README.md:25,40-41` omits root scripts `install:all`, `dev:server`, `dev:client` and client `@vitejs/plugin-react` / `react()`.
  - `SWIGGY_MCP_CONTRACT.md:16,23,26,58,61,63-74`: note `Content-Type`/`Authorization` headers, mark RFC 9728 `/.well-known/oauth-protected-resource` *(not yet called)*, document `SWIGGY_*_ACCESS_TOKEN` env preload, note `checkout` in ID hygiene (`:58`), note `tools/list` is not called (`:61`), note `temperature: 0.1` (`:63-74`), and re-verify doc-only tool name `get_food_delivery_status` (`:43`, not confirmed in public docs returned by search; `track_food_order` / `get_food_order_details` appeared instead).
  - `AGENT.md:93` says `"collated Swiggy-issued invoice breakdown"` — add `"simulated"` qualifier for clarity.

---

## 12. Do-Not-Break Golden Reference Totals (`XC-5`, `BE-2`, `BE-6`, `XC-8`)

| Preset | Tier (`fullIm`) | Split (V / NV) | Cap | Food | Instamart | Grand Total | GST | Buffer | ₹/head (util%) | Slots (IM / Food / Break) |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- | :--- |
| **Hackathon · 150** | `standard` (`true`) | `105 / 45` (`53V+23NV`, `52V+22NV`) | `₹30,000` | `₹21,580` (`₹11,017 + ₹10,563`) | `₹6,895` | **`₹28,475`** | `₹1,809` | `₹1,525` | `₹189.83` (`94.92%`) | `12:00 PM` / `12:45 PM` / `1:00 PM` |
| **Workshop · 60** | `value` (`true`) | `48 / 12` (1 kitchen) | `₹10,800` | `₹5,439` (incl. `₹59` del) | `₹3,407` | **`₹8,846`** | `₹639` | `₹1,954` | `₹147.43` (`81.91%`) | `12:30 PM` / `1:15 PM` / `1:30 PM` |
| **Fest Crew · 250** | `value` (`true`) | `150 / 100` (`75V+50NV` × 2) | `₹40,000` | `₹23,704` (`₹11,655 + ₹12,049`) | `₹11,440` | **`₹35,144`** | `₹2,420` | `₹4,856` | `₹140.58` (`87.86%`) | `11:30 AM` / `12:15 PM` / `12:30 PM` |

*(Edge-case reference if needed: `hc=150, bph=50` → `value`, `fullIm=false`, Food `13951` + IM `2594` = `16545`, buf `-9045`; `hc=30, bph=50, veg=0` → `4138` incl. `₹35` IM delivery; `hc=300, bph=1000` → `premium`, `73950`.)*

---

## 13. Pre-Submission Manual Checks (Human Only)

- [ ] Confirm GitHub repo `https://github.com/dkrrish9/Concierge.git` is set to **Private** (`AGENT.md:34`).
- [ ] Confirm `gemini-3.5-flash-lite` responds live with your `GEMINI_API_KEY` if recording live AI mode (do not fall back silently during demo).
- [ ] Confirm 5-slide PDF deck matches Preset 1 (`Hackathon · 150`, `₹28,475` / `₹30,000`, `105 veg / 45 non-veg`, `12:00 PM` / `12:45 PM` / `1:00 PM`) and replaces `[N]/[X]/[Y]/[Z]` with real survey counts.
- [ ] Test unlisted video link in an **incognito window** before submitting on Tally.
- [ ] Verify `npm test`, `npm run build`, and `git status` are clean after fixes.

---

## 14. Audit Subagent Roster (20/20 Completed)

- **Frontend (6):** `FE-1` App State & Data Flow · `FE-2` Dual Cart & Checkout UX · `FE-3` TraceDrawer & Observability · `FE-4` InvoicePack & Export · `FE-5` Styling, Design System & Print CSS · `FE-6` Accessibility & HTML Semantics
- **Backend (6):** `BE-1` Express API & Server Lifecycle · `BE-2` Deterministic Planner & Math · `BE-3` Catalog & Domain Realism · `BE-4` Swiggy MCP Client & OAuth 2.1 · `BE-5` Gemini AI & Tool-Calling · `BE-6` Backend Test & Coverage
- **Cross-Cutting (8):** `XC-1` Full-Stack Security · `XC-2` Build, Config & Dev/Prod Parity · `XC-3` Architecture & README Docs Drift · `XC-4` MCP & Gemini Contract Docs Drift · `XC-5` Demo Scenario & Facts Accuracy · `XC-6` Hackathon Judge & Rubric · `XC-7` Frontend Runtime, Perf & Resilience · `XC-8` Live Build, Test & HTTP Runtime Verification
