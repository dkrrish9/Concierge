import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { CAMPUS_ADDRESSES } from './catalog.js';
import { DEFAULT_PRESET, buildInvoicePack, computePlan } from './planner.js';
import {
  callMcpTool,
  completeOAuthFlow,
  disconnectMcp,
  getMcpStatus,
  startOAuthFlow,
} from './mcp.js';
import { getGeminiStatus, orchestrateConciergePlan } from './gemini.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3001);
const APP_BASE_URL = process.env.APP_BASE_URL || `http://localhost:5173`;

app.use(express.json({ limit: '1mb' }));

// ponytail: in-memory single-session demo state; swap for Redis/SQLite for multi-user deployment.
let currentSession = {
  ...computePlan(DEFAULT_PRESET),
  trace: [],
  approvals: { food: null, im: null },
};

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    gemini: getGeminiStatus(),
    mcp: getMcpStatus(),
    addresses: CAMPUS_ADDRESSES,
  });
});

app.get('/api/preset', (_req, res) => {
  res.json({
    preset: DEFAULT_PRESET,
    addresses: CAMPUS_ADDRESSES,
    presets: [
      DEFAULT_PRESET,
      {
        eventType: 'Workshop',
        eventName: 'AI Product Design Workshop',
        headcount: 60,
        budgetPerHead: 180,
        vegPercent: 80,
        allergies: ['nuts'],
        targetTime: '13:30',
        campusDropPoint: 'addr_campus_seminar_hall',
        prompt:
          'Workshop for 60 students at CS Block Seminar Hall before 1:30 PM, ₹180/head, 80% veg, nut-free.',
      },
      {
        eventType: 'Fest Crew',
        eventName: 'Annual Cultural Fest Volunteer Lunch',
        headcount: 250,
        budgetPerHead: 160,
        vegPercent: 60,
        allergies: [],
        targetTime: '12:30',
        campusDropPoint: 'addr_campus_sac_lawn',
        prompt:
          'Fest volunteer lunch for 250 people at SAC Lawn before 12:30 PM, ₹160/head cap, 60:40 veg/non-veg.',
      },
    ],
  });
});

app.post('/api/plan', async (req, res) => {
  try {
    const { usePrompt = false, ...rawInput } = req.body || {};
    const result = await orchestrateConciergePlan(rawInput, { usePrompt });
    currentSession = {
      ...result,
      approvals: { food: null, im: null },
    };
    res.json({
      ...result,
      approvals: currentSession.approvals,
      mcp: getMcpStatus(),
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Separate human-in-the-loop approval endpoint for Swiggy Food MCP ONLY.
app.post('/api/cart/food/approve', async (req, res) => {
  try {
    if (!req.body?.humanConfirmed) {
      return res.status(400).json({ error: 'Explicit organiser confirmation is required.' });
    }
    const { foodCart, plan } = currentSession;
    const trace = [];
    const orderResult = await callMcpTool(
      'food',
      'place_food_order',
      {
        addressId: plan.input.campusDropPoint,
        restaurants: foodCart.restaurants.map((r) => ({
          restaurantId: r.restaurantId,
          boxCount: r.boxCount,
          total: r.bill.total,
        })),
        scheduledSlot: foodCart.slot.label,
        totalAmount: foodCart.bill.total,
      },
      trace,
    );

    const approval = {
      approved: true,
      mode: trace[0]?.mode || 'simulated',
      orderIds:
        orderResult?.orderIds ||
        foodCart.restaurants.map((_, i) => `SWG-FD-${Date.now().toString().slice(-6)}-${i + 1}`),
      scheduledSlot: foodCart.slot.label,
      approvedAt: new Date().toISOString(),
    };
    currentSession.approvals.food = approval;
    currentSession.trace = [...currentSession.trace, ...trace];
    currentSession.invoicePack = buildInvoicePack(
      currentSession.plan,
      currentSession.foodCart,
      currentSession.imCart,
      currentSession.approvals,
    );

    res.json({
      approval,
      trace,
      invoicePack: currentSession.invoicePack,
      approvals: currentSession.approvals,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Separate human-in-the-loop approval endpoint for Swiggy Instamart MCP ONLY.
app.post('/api/cart/im/approve', async (req, res) => {
  try {
    if (!req.body?.humanConfirmed) {
      return res.status(400).json({ error: 'Explicit organiser confirmation is required.' });
    }
    const { imCart, plan } = currentSession;
    const trace = [];
    const orderResult = await callMcpTool(
      'im',
      'checkout',
      {
        addressId: plan.input.campusDropPoint,
        storeId: imCart.store.storeId,
        items: imCart.items.map((i) => ({ spinId: i.spinId, skuId: i.skuId, quantity: i.quantity })),
        scheduledSlot: imCart.slot.label,
        totalAmount: imCart.bill.total,
      },
      trace,
    );

    const approval = {
      approved: true,
      mode: trace[0]?.mode || 'simulated',
      orderId: orderResult?.orderId || `SWG-IM-${Date.now().toString().slice(-6)}`,
      scheduledSlot: imCart.slot.label,
      approvedAt: new Date().toISOString(),
    };
    currentSession.approvals.im = approval;
    currentSession.trace = [...currentSession.trace, ...trace];
    currentSession.invoicePack = buildInvoicePack(
      currentSession.plan,
      currentSession.foodCart,
      currentSession.imCart,
      currentSession.approvals,
    );

    res.json({
      approval,
      trace,
      invoicePack: currentSession.invoicePack,
      approvals: currentSession.approvals,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Per-server OAuth 2.1 + PKCE flows for live mcp.swiggy.com/food and mcp.swiggy.com/im.
app.get('/api/oauth/:server/start', async (req, res) => {
  try {
    const server = req.params.server;
    const redirectUri = `${req.protocol}://${req.get('host')}/api/oauth/${server}/callback`;
    const authUrl = await startOAuthFlow(server, redirectUri);
    res.redirect(authUrl);
  } catch (err) {
    res.status(502).json({
      error: `Could not start Swiggy OAuth for ${req.params.server}: ${err.message}`,
    });
  }
});

app.get('/api/oauth/:server/callback', async (req, res) => {
  try {
    const { code, state, error } = req.query;
    if (error) return res.redirect(`${APP_BASE_URL}/?oauthError=${encodeURIComponent(String(error))}`);
    await completeOAuthFlow(req.params.server, String(code), String(state));
    res.redirect(`${APP_BASE_URL}/?connected=${encodeURIComponent(req.params.server)}`);
  } catch (err) {
    res.redirect(`${APP_BASE_URL}/?oauthError=${encodeURIComponent(err.message)}`);
  }
});

app.post('/api/oauth/:server/disconnect', (req, res) => {
  try {
    disconnectMcp(req.params.server);
    res.json({ ok: true, mcp: getMcpStatus() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

const distDir = path.resolve(__dirname, '../client/dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  const gemini = getGeminiStatus();
  const mcp = getMcpStatus();
  console.log(`Swiggy Campus Concierge API running at http://localhost:${PORT}`);
  console.log(`  Gemini AI:     ${gemini.configured ? `LIVE (${gemini.model})` : 'fallback (GEMINI_API_KEY not set)'}`);
  console.log(`  Food MCP:      ${mcp.food.mode.toUpperCase()} (${mcp.food.endpoint})`);
  console.log(`  Instamart MCP: ${mcp.im.mode.toUpperCase()} (${mcp.im.endpoint})`);
});
