# Demo Numbers, Deck Facts & Anti-Hallucination Guardrails

Every prototype number below was generated directly by running `computePlan()` from `server/planner.js` on 21 Dec 2026.

## 1. Machine-Verified Prototype Preset Outputs

### Preset 1 (Signature Demo — Matches Slide 3): `Hackathon · 150`
- **Inputs:** 150 people · ₹200/head (**₹30,000 cap**) · 70:30 veg/non-veg · `peanuts` excluded · Meal break **1:00 PM** · `Main Auditorium — North Gate Bay`
- **Selected Tier:** `standard` (`includesSnackCrates: true`)
- **Meal Split:** **105 Veg** + **45 Non-Veg** = **150 boxes**
- **Staggered Schedule:** Instamart **`12:00 PM`** → Food **`12:45 PM`** → Break **`1:00 PM`**
- **Food MCP Total:** **₹21,580** (subtotal ₹19,952 + packaging ₹600 + 5% GST ₹1,028 + delivery ₹0)
  - `Spice Route Kitchen`: **53 Veg + 23 Non-Veg = 76 boxes** · subtotal ₹10,188 + packaging ₹304 + GST ₹525 + delivery ₹0 = **₹11,017**
  - `Bowl & Millet Express`: **52 Veg + 22 Non-Veg = 74 boxes** · subtotal ₹9,764 + packaging ₹296 + GST ₹503 + delivery ₹0 = **₹10,563**
- **Instamart MCP Total:** **₹6,895** (subtotal ₹6,065 + GST ₹781 + handling ₹49 + delivery ₹0; dynamic HSN set `2201 / 2202 / 2106 / 4823 / 4419`)
  - Bisleri 250 ml (Case of 48): **4 cases** (192 units, HSN 2201, 18% GST) — ₹880
  - Assorted Fruit Drinks 150 ml (Pack of 30): **5 packs** (150 units, HSN 2202, 12% GST) — ₹1,800
  - Baked Chips & Makhana (Crate of 25): **6 crates** (150 units, HSN 2106, 12% GST) — ₹2,040
  - Areca Plates (Pack of 50): **3 packs** (150 units, HSN 4823, 12% GST) — ₹735
  - Paper Cups 200 ml (Pack of 100): **2 packs** (200 units, HSN 4823, 12% GST) — ₹280
  - Wooden Spoons & Napkins (Pack of 100): **2 packs** (200 units, HSN 4419, 12% GST) — ₹330
- **Combined Grand Total:** **₹28,475** (Total GST: **₹1,809**) · **Buffer:** **₹1,525** · **Actual/head:** **₹189.83** (`94.92%` cap used)
- **GST 2.0 caveat (`CAT-02`):** Instamart SKU slabs above intentionally retain pre-Sep 2025 GST rates in `server/catalog.js` so Preset 1 matches Slide 3 totals (`₹6,895` / `₹28,475`) until a coordinated deck + doc + catalog resync.

### Preset 2: `Workshop · 60`
- **Inputs:** 60 people · ₹180/head (**₹10,800 cap**) · 80:20 veg/non-veg · `nuts` excluded · Break **1:30 PM** · `CS Block — Seminar Hall 3`
- **Selected Tier:** `value` · **1 restaurant** (`Campus Tiffin Co.`, 48V / 12NV)
- **Schedule:** Instamart **`12:30 PM`** → Food **`1:15 PM`** → Break **`1:30 PM`**
- **Totals:** Food **₹5,439** (incl. ₹59 delivery fee since subtotal ₹4,944 < ₹5,000) + Instamart **₹3,407** = **₹8,846** (GST **₹639**) · **Buffer:** **₹1,954** · **Actual/head:** **₹147.43** (`81.91%`)

### Preset 3: `Fest Crew · 250`
- **Inputs:** 250 people · ₹160/head (**₹40,000 cap**) · 60:40 veg/non-veg · no exclusions · Break **12:30 PM** · `Student Activity Centre (SAC) Lawn`
- **Selected Tier:** `value` · **2 restaurants** (`Campus Tiffin Co.` 75V/50NV = **₹11,655**; `Annapurna Express Kitchen` 75V/50NV = **₹12,049**)
- **Schedule:** Instamart **`11:30 AM`** → Food **`12:15 PM`** → Break **`12:30 PM`**
- **Totals:** Food **₹23,704** + Instamart **₹11,440** = **₹35,144** (GST **₹2,420**) · **Buffer:** **₹4,856** · **Actual/head:** **₹140.58** (`87.86%`)

## 2. Business Case Numbers (From `AGENT.md` — Illustrative Assumptions Only)

> Label clearly as **illustrative / assumed planning targets** — never cite as Swiggy internal actuals, audited revenue, or survey findings.

- Campus scale assumption: `20–50` clubs/campus, `30–300` people/event
- Illustrative AOV range: `₹5K–₹50K+` (base example `₹15K`)
- Mature single-campus North Star GMV: `20 orders/mo × ₹15K = ₹3L/mo` (`₹36L/yr`); `₹3 Cr/mo` across `100` campuses
- Illustrative take-rate proxy (Slide 4 suggestion): `15–20%` → `₹45–60K/mo` gross revenue proxy per mature campus
- Execution plan: Phase 1 (`4 wks`, `1 campus`, `2–3 clubs`, pilot budget `₹50K–₹1L` excl. FTE eng & existing infra) → Phase 2 (`5 campuses`) → Phase 3 (`100 campuses`)
- Competition rewards: Winner `₹1,50,000 + PPI` · Runner-up `₹50,000` · Top 50 `₹2,000` DineCash/team
- **Primary research placeholders (`[N]`, `[X]`, `[Y]`, `[Z]`):** MUST come from real student survey/interview responses before Round 1 PDF export (**never invent survey stats**).

## 3. DO NOT CLAIM / HALLUCINATE Table

| Do NOT Claim | Truth to State Instead |
| :--- | :--- |
| "Food + Instamart merge into one Swiggy cart / checkout" | Separate MCP servers, separate logins, separate carts, separate checkouts staged side-by-side |
| "Our LLM calculates the quantities, splits, and GST" | All math runs deterministically in `server/planner.js`; Gemini only orchestrates tool calls |
| "Live Swiggy order placed" (when pills say `Sim`) | Clearly label as **Simulated MCP mode** using real Swiggy tool names unless OAuth pill says `Live` |
| "GSTINs / FSSAI numbers in Invoice Pack are real" | Synthetic placeholders in `server/catalog.js` until live Swiggy tax invoices are connected |
| "Swiggy Club Credit / Treasurer billing works today" | Phase 2/3 roadmap preview (disabled UI element only) |
| "Allergen check guarantees allergen-free live meals" | Checks mock `allergens` tags only; live menu allergen tags must be verified with the restaurant |
| "Survey showed X% of students..." (without real data) | Keep `[N]/[X]/[Y]/[Z]` blank until replaced with verified primary research responses |
| "Prototype / repo is public" | Prohibited — keep private/unlisted without prior Swiggy approval |

## 4. ~2-Minute Walkthrough Video Script (Exact UI Labels)

1. **0:00–0:15 — Problem & Fit:** Mention campus catering chaos (phone calls, WhatsApp threads, UPI fronting, scattered receipts) and point to the stacked 2-line header (**`Swiggy Campus Concierge`** / `Food for Thought 2.0 · Dual MCP Bulk-Ordering Copilot`) + mode pills (**`Gemini: Live`** / **`Fallback`**, **`Food MCP: Live`** / **`Sim`**, **`Instamart MCP: Live`** / **`Sim`** — explicitly state whether each is `Fallback`/`Sim` or `Live`).
2. **0:15–0:35 — Signature Input:** Show pre-loaded **`Hackathon · 150`** preset (`₹200`/head, `₹30,000 cap`, 70:30 veg/non-veg, before `1:00 PM`, dropdown option **`Main Auditorium — North Gate Bay — Gate 2 Loading Bay, Academic Block A, Main Campus`**). Optionally tweak controls and click **`Update Plan`** (uses structured controls directly), or edit the brief and click **`Parse Prompt with Copilot`**.
3. **0:35–0:55 — Deterministic Plan:** Point at **`105 Veg`** / **`45 Non-Veg`**, **`₹28,475` / `₹30,000`** (`₹1,525 buffer`, **`₹189.83`** actual / head), **`2 Kitchens + 1 Store`**, the staggered slots (**`12:00 PM` `Instamart MCP Drop`** → **`12:45 PM` `Food MCP Drop`** → **`1:00 PM` `Hackathon Break`**), and the allergen confirmation strip (`0 mock-catalog matches for peanuts — verify live kitchen allergens before dispatch.`).
4. **0:55–1:15 — MCP JSON-RPC Trace Drawer:** Click **`JSON-RPC Trace`** to open **`MCP JSON-RPC Trace`**, filter with **`All`**, **`Food`**, **`Instamart`**, and **`Gemini`**, expand `search_restaurants` / `update_food_cart` / `search_products` / `update_cart`, and explicitly call out the summary/entry badge (**`Simulated`** / `simulated` vs **`Live`** / `live` / `simulated-fallback`).
5. **1:15–1:40 — Dual Staged Carts & Manual Approval:** Highlight the divider **`No Fake Cart Merge · Separate MCP Servers · Separate Checkouts`**. Check the Instamart box and click **`Approve & Checkout Instamart · ₹6,895`** (`SWG-IM-*` in simulated mode); separately check the Food box and click **`Approve & Place Food Order · ₹21,580`** (2 restaurant `SWG-FD-*` IDs in simulated mode). Click the post-approval **`View Collated Invoice Pack →`** CTA.
6. **1:40–2:00 — Reimbursement Pack & Roadmap:** On **`2. Invoice & Reimbursement Pack`**, show all 3 GST invoices totaling **₹28,475** (₹1,809 GST, **`Totals`** row) and **explicitly state on camera that these 3 invoices are simulated / synthetic GSTINs & invoice numbers (not Swiggy-issued GST tax invoices)**. Hover **`Download CSV`** / **`Print / Save PDF`**, and distinguish the top-bar pill (**`Club Credit / Treasurer Approval Link · Phase 2 (stops UPI cash-fronting)`**) from the disabled Tab 2 card (**`Club Credit / Treasurer Approval Link`**, badge **`Phase 2/3 Roadmap`**, button **`Send to Treasurer (Preview)`**).
