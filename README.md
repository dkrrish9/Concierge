# Swiggy Campus Concierge

Prototype webapp for **Swiggy Food for Thought Challenge 2.0** — a B2B2C bulk-ordering portal and AI copilot for college clubs, fests, hackathons, and workshops (30–300 attendees).

> **Confidentiality rule:** Do **not** publish, deploy publicly, or share this repo, demo video, or deck outside competition reviewers without prior Swiggy approval. Keep demo links unlisted/reviewer-only.

## What Is Grounded Here (Anti-Hallucination Index)

Read the relevant doc before editing code, slides, or demo scripts:

| File | Single Source of Truth For |
| :--- | :--- |
| [`AGENT.md`](./AGENT.md) | Competition rules, deadlines (22 Dec 2026), product brief, 5-slide checklist *(local-only, excluded via `.git/info/exclude`)* |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Real vs simulated matrix, exact API routes, deterministic math rules, known simplifications |
| [`docs/SWIGGY_MCP_CONTRACT.md`](./docs/SWIGGY_MCP_CONTRACT.md) | Verified `mcp.swiggy.com` OAuth 2.1 + PKCE + DCR endpoints, real tool names, Gemini REST contract |
| [`docs/DEMO_AND_FACTS.md`](./docs/DEMO_AND_FACTS.md) | Machine-verified preset totals, illustrative business metrics, "Do Not Claim" table, ~2-min video script |

## Repository Structure

```text
swiggy/
├── AGENT.md                        # Competition brief & checklist (local-only; not tracked in git)
├── README.md                       # This file
├── .env.example                    # Tracked env template (copy to .env)
├── package.json                    # Root scripts: install:all, dev, dev:server, dev:client, build, start, test (Node >=24)
├── scripts/dev.mjs                 # Starts Express (:3001) + Vite (:5173) together
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SWIGGY_MCP_CONTRACT.md
│   └── DEMO_AND_FACTS.md
├── server/
│   ├── package.json                # Single runtime dep: express ^5.1.0 (Node >=24 native fetch/crypto/test)
│   ├── index.js                    # Express API + static serving of client/dist
│   ├── planner.js                  # Deterministic split, tiering, GST, slots, prompt fallback, invoice pack
│   ├── catalog.js                  # Simulated campus addresses, restaurants & Instamart SKUs
│   ├── mcp.js                      # Dual Swiggy MCP client (OAuth 2.1 + PKCE + DCR) + simulation fallback
│   ├── gemini.js                   # Gemini REST tool-calling loop + deterministic fallback
│   └── planner.test.js             # node --test invariants (5 tests; npm test runs server/*.test.js)
└── client/
    ├── package.json                # react, react-dom, lucide-react; devDeps: vite, @vitejs/plugin-react, tailwindcss, @tailwindcss/vite (Node >=24)
    ├── vite.config.js              # react() + @tailwindcss/vite + dev/preview proxy: /api -> http://127.0.0.1:3001 (changeOrigin: false)
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx                 # Organiser brief, plan summary, dual carts, header OAuth status
        ├── styles.css              # Tailwind CSS v4 (@import "tailwindcss") + @theme tokens + @media print
        ├── utils/
        │   └── format.js           # INR currency formatters (inr, inr2)
        └── components/
            ├── TraceDrawer.jsx     # Slide-over MCP JSON-RPC trace viewer (live vs simulated)
            └── InvoicePack.jsx     # Printable simulated GST invoice pack + CSV export + Phase 2/3 card
```

## Quick Start

Requires **Node.js `>=24`** (declared in `engines` across root, `server/`, and `client/` `package.json`; uses native `fetch`, `crypto`, `node:test`, and `--env-file-if-exists=.env`).

```bash
# 1. Install dependencies (server + client)
npm run install:all

# 2. Optional: configure keys (app works in simulated/fallback mode without .env)
cp .env.example .env

# 3. Run unit tests (runs node --test server/*.test.js)
npm test

# 4. Run in development (API on :3001, Vite UI on :5173)
npm run dev
#    Or run individually: npm run dev:server  /  npm run dev:client

# 5. Production build & single-server start (serves client/dist on :3001)
npm run build && npm start
```

## Environment Variables (`.env`)

Verbatim contract from [`.env.example`](./.env.example) (tracked template; copy to `.env`, never commit `.env`).

| Variable | Required? | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional (needed for live AI tool-calling) | *(empty)* | Google AI Studio key sent via `x-goog-api-key` header |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | Gemini model ID for `generateContent` REST endpoint |
| `PORT` | Optional | `3001` | Express HTTP port |
| `HOST` | Optional | `127.0.0.1` | Express bind address (loopback by default) |
| `APP_BASE_URL` | Optional | *(unset → relative `/?...`)* | Frontend origin for OAuth callback redirects; leave unset for single-server prod, or set `http://localhost:5173` for standalone Vite dev |
| `OAUTH_REDIRECT_BASE_URL` | Optional | *(unset)* | Explicit origin for Swiggy OAuth `redirect_uri` (overrides `Host` header) |
| `SWIGGY_FOOD_ACCESS_TOKEN` | Optional | *(empty)* | Pre-issued Bearer JWT for `https://mcp.swiggy.com/food` |
| `SWIGGY_IM_ACCESS_TOKEN` | Optional | *(empty)* | Pre-issued Bearer JWT for `https://mcp.swiggy.com/im` |

Swiggy MCP does **not** use a static developer API key — see [`docs/SWIGGY_MCP_CONTRACT.md`](./docs/SWIGGY_MCP_CONTRACT.md).
