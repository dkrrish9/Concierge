# Swiggy Campus Concierge

Prototype webapp for **Swiggy Food for Thought Challenge 2.0** — a B2B2C bulk-ordering portal and AI copilot for college clubs, fests, hackathons, and workshops (30–300 attendees).

> **Confidentiality rule:** Do **not** publish, deploy publicly, or share this repo, demo video, or deck outside competition reviewers without prior Swiggy approval. Keep demo links unlisted/reviewer-only.

## What Is Grounded Here (Anti-Hallucination Index)

Read the relevant doc before editing code, slides, or demo scripts:

| File | Single Source of Truth For |
| :--- | :--- |
| [`AGENT.md`](./AGENT.md) | Competition rules, deadlines (22 Dec 2026), product brief, 5-slide checklist |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Real vs simulated matrix, exact API routes, deterministic math rules, known simplifications |
| [`docs/SWIGGY_MCP_CONTRACT.md`](./docs/SWIGGY_MCP_CONTRACT.md) | Verified `mcp.swiggy.com` OAuth 2.1 + PKCE + DCR endpoints, real tool names, Gemini REST contract |
| [`docs/DEMO_AND_FACTS.md`](./docs/DEMO_AND_FACTS.md) | Machine-verified preset totals, illustrative business metrics, "Do Not Claim" table, ~2-min video script |

## Repository Structure

```text
swiggy/
├── AGENT.md                        # Competition brief & submission checklist
├── README.md                       # This file
├── .env.example                    # Environment variable template (copy to .env)
├── package.json                    # Root scripts (dev, build, start, test)
├── scripts/dev.mjs                 # Starts Express (:3001) + Vite (:5173) together
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SWIGGY_MCP_CONTRACT.md
│   └── DEMO_AND_FACTS.md
├── server/
│   ├── package.json                # Single runtime dep: express ^5.1.0 (Node 24 native fetch/crypto/test)
│   ├── index.js                    # Express API + static serving of client/dist
│   ├── planner.js                  # Deterministic split, tiering, GST, slots, prompt fallback, invoice pack
│   ├── catalog.js                  # Simulated campus addresses, restaurants & Instamart SKUs
│   ├── mcp.js                      # Dual Swiggy MCP client (OAuth 2.1 + PKCE + DCR) + simulation fallback
│   ├── gemini.js                   # Gemini REST tool-calling loop + deterministic fallback
│   └── planner.test.js             # node --test invariants (5 tests)
└── client/
    ├── package.json                # react, react-dom, vite, tailwindcss, @tailwindcss/vite, lucide-react
    ├── vite.config.js              # @tailwindcss/vite + dev proxy: /api -> http://localhost:3001
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx                 # Organiser brief, plan summary, dual carts, header OAuth status
        ├── styles.css              # Tailwind CSS v4 (@import "tailwindcss") + @theme burgundy/blush tokens
        └── components/
            ├── TraceDrawer.jsx     # Slide-over JSON-RPC trace viewer (live vs simulated)
            └── InvoicePack.jsx     # Printable GST invoice pack + CSV export + Phase 2 badge
```

## Quick Start

Requires **Node.js 24+** (uses native `fetch`, `crypto`, `node:test`, and `--env-file-if-exists=.env`).

```bash
# 1. Install dependencies (server + client)
npm run install:all

# 2. Optional: configure keys (app works in simulated/fallback mode without .env)
cp .env.example .env

# 3. Run unit tests (deterministic math invariants)
npm test

# 4. Run in development (API on :3001, Vite UI on :5173)
npm run dev

# 5. Production build & single-server start (serves client/dist on :3001)
npm run build && npm start
```

## Environment Variables (`.env`)

Verbatim contract from [`.env.example`](./.env.example). Never commit `.env`.

| Variable | Required? | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional (needed for live AI tool-calling) | *(empty)* | Google AI Studio key sent via `x-goog-api-key` header |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | Gemini model ID for `generateContent` REST endpoint |
| `PORT` | Optional | `3001` | Express HTTP port |
| `APP_BASE_URL` | Optional | `http://localhost:5173` | Frontend URL used for OAuth callback redirects |
| `SWIGGY_FOOD_ACCESS_TOKEN` | Optional | *(empty)* | Pre-issued Bearer JWT for `https://mcp.swiggy.com/food` |
| `SWIGGY_IM_ACCESS_TOKEN` | Optional | *(empty)* | Pre-issued Bearer JWT for `https://mcp.swiggy.com/im` |

Swiggy MCP does **not** use a static developer API key — see [`docs/SWIGGY_MCP_CONTRACT.md`](./docs/SWIGGY_MCP_CONTRACT.md).
