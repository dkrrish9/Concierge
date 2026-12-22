import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { CAMPUS_ADDRESSES } from './catalog.js';
import { DEFAULT_PRESET, buildInvoicePack, computePlan } from './planner.js';
import {
  callMcpTool,
  completeOAuthFlow,
  disconnectMcp,
  getEffectiveAddresses,
  getMcpStatus,
  hasLiveAddressesLoaded,
  isServerLive,
  listMcpTools,
  refreshAccessToken,
  startOAuthFlow,
  syncLiveAddresses,
} from './mcp.js';
import {
  buildLocationArgs,
  getGeminiStatus,
  orchestrateConciergePlan,
  parseLiveFoodCartResponse,
} from './gemini.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_TRACE = 200;
const ALLOWED_SERVERS = new Set(['food', 'im']);
const SERVER_LABELS = { food: 'Food', im: 'Instamart' };
const LOCAL_HOST_RE = /^(localhost|127\.0\.0\.1|\[::1\]):(\d+)$/;

function parsePort(raw) {
  const value = raw === undefined || raw === '' ? 3001 : Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`Invalid PORT "${raw}". Expected an integer between 1 and 65535.`);
  }
  return value;
}

function validateBaseUrl(name, raw) {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${name} "${trimmed}". Expected an http:// or https:// URL.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid ${name} "${trimmed}". Only http: and https: protocols are allowed.`);
  }
  return parsed;
}

const PORT = parsePort(process.env.PORT);
const HOST = process.env.HOST?.trim() || '127.0.0.1';
const APP_BASE_URL = validateBaseUrl('APP_BASE_URL', process.env.APP_BASE_URL);
const OAUTH_REDIRECT_BASE_URL = validateBaseUrl(
  'OAUTH_REDIRECT_BASE_URL',
  process.env.OAUTH_REDIRECT_BASE_URL,
);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  next();
});
app.use(express.json({ limit: '16kb' }));

function isPlainObjectBody(body) {
  return body !== null && typeof body === 'object' && !Array.isArray(body);
}

function assertValidServer(server) {
  if (typeof server !== 'string' || !ALLOWED_SERVERS.has(server)) {
    const err = new Error(`Unknown MCP server: ${String(server)}. Expected "food" or "im".`);
    err.status = 400;
    throw err;
  }
}

function getServerModes(mcpStatus = getMcpStatus()) {
  return {
    food: mcpStatus.food.mode,
    im: mcpStatus.im.mode,
  };
}

function resolveOAuthRedirectBase(req) {
  if (OAUTH_REDIRECT_BASE_URL) return OAUTH_REDIRECT_BASE_URL.origin;
  if (APP_BASE_URL) return APP_BASE_URL.origin;
  const host = req.get('host');
  if (host) {
    const match = LOCAL_HOST_RE.exec(host);
    if (match) {
      const hostPort = Number(match[2]);
      if (hostPort === PORT || hostPort === 5173) {
        return `http://${host}`;
      }
    }
  }
  return `http://127.0.0.1:${PORT}`;
}

function buildAppRedirect(params) {
  const qs = new URLSearchParams(params).toString();
  if (APP_BASE_URL) {
    const url = new URL('/', APP_BASE_URL);
    url.search = qs;
    return url.toString();
  }
  return qs ? `/?${qs}` : '/';
}

function readCookie(req, name) {
  const header = req.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    if (part.slice(0, eqIdx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eqIdx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isAllowedOrigin(origin, req) {
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (APP_BASE_URL) return parsed.origin === APP_BASE_URL.origin;
  const reqHost = req.get('host');
  if (reqHost) {
    const match = LOCAL_HOST_RE.exec(reqHost);
    if (
      match &&
      (Number(match[2]) === PORT || Number(match[2]) === 5173) &&
      parsed.origin === `http://${reqHost}`
    ) {
      return true;
    }
  }
  const portNum = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
  return (
    (parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]') &&
    (portNum === PORT || portNum === 5173)
  );
}

function requireSameOrigin(req, res, next) {
  if (req.get('sec-fetch-site') === 'cross-site') {
    return res.status(403).json({ error: 'Cross-site request blocked.' });
  }
  const origin = req.get('origin');
  if (origin && !isAllowedOrigin(origin, req)) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }
  next();
}

function appendTrace(sessionRef, entries = []) {
  const normalized = entries.map((entry) =>
    entry && typeof entry === 'object' && !entry.id
      ? { ...entry, id: crypto.randomUUID() }
      : entry,
  );
  const combined = [...(sessionRef.trace || []), ...normalized];
  sessionRef.trace = combined.length > MAX_TRACE ? combined.slice(-MAX_TRACE) : combined;
}

function createInitialSession() {
  const computed = computePlan(DEFAULT_PRESET);
  const approvals = { food: null, im: null };
  const serverModes = getServerModes();
  return {
    ...computed,
    invoicePack: buildInvoicePack(
      computed.plan,
      computed.foodCart,
      computed.imCart,
      approvals,
      serverModes,
    ),
    trace: [],
    approvals: { ...approvals, foodKitchens: {} },
    resolvedAddresses: { food: null, im: null },
  };
}

// ponytail: in-memory single-session demo state; swap for Redis/SQLite for multi-user deployment.
let currentSession = createInitialSession();
const approveInFlight = new WeakMap();

app.get('/api/health', async (_req, res) => {
  if ((isServerLive('food') || isServerLive('im')) && !hasLiveAddressesLoaded()) {
    await syncLiveAddresses().catch(() => {});
  }
  const { addresses, source: addressSource, liveCount: liveAddressCount } = getEffectiveAddresses();
  res.json({
    ok: true,
    gemini: getGeminiStatus(),
    mcp: getMcpStatus(),
    addresses,
    addressSource,
    liveAddressCount,
  });
});

app.get('/api/preset', (_req, res) => {
  const { addresses, source: addressSource } = getEffectiveAddresses();
  res.json({
    preset: DEFAULT_PRESET,
    addresses,
    addressSource,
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

app.post('/api/plan', requireSameOrigin, async (req, res) => {
  try {
    if (!isPlainObjectBody(req.body)) {
      return res.status(400).json({ error: 'Request body must be a JSON object.' });
    }
    const { usePrompt, ...rawInput } = req.body;
    const result = await orchestrateConciergePlan(rawInput, { usePrompt: usePrompt === true });
    const mcp = getMcpStatus();
    const serverModes = getServerModes(mcp);
    const approvals = { food: null, im: null, foodKitchens: {} };
    const nextSession = {
      ...result,
      invoicePack: buildInvoicePack(
        result.plan,
        result.foodCart,
        result.imCart,
        approvals,
        serverModes,
      ),
      trace: [],
      approvals,
      resolvedAddresses: result.resolvedAddresses || { food: null, im: null },
    };
    appendTrace(nextSession, Array.isArray(result.trace) ? result.trace : []);
    currentSession = nextSession;

    const { addresses, source: addressSource } = getEffectiveAddresses();
    res.json({
      ...result,
      addresses: result.addresses || addresses,
      addressSource: result.addressSource || addressSource,
      trace: nextSession.trace,
      invoicePack: nextSession.invoicePack,
      approvals: nextSession.approvals,
      mcp,
      serverModes,
    });
  } catch (err) {
    const status =
      Number.isInteger(err?.status) && err.status >= 400 && err.status <= 499 ? err.status : 500;
    if (status >= 500) {
      console.error('[api/plan] Error:', err?.message || err);
    }
    res.status(status).json({
      error: status >= 500 ? 'Internal server error.' : err.message || 'Bad request.',
    });
  }
});

async function handleCartApprove(server, req, res, next) {
  if (!isPlainObjectBody(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }
  if (req.body.humanConfirmed !== true) {
    return res.status(400).json({ error: 'Explicit organiser confirmation is required.' });
  }

  const sessionRef = currentSession;
  const { foodCart, imCart, plan } = sessionRef;
  if (!plan.withinBudget && req.body.overBudgetConfirmed !== true) {
    return res.status(400).json({
      error: 'This plan exceeds the budget cap. Confirm over-budget approval to proceed.',
    });
  }

  const label = SERVER_LABELS[server];
  const isSequential =
    server === 'food' &&
    Boolean(foodCart?.sequentialStaging && foodCart.restaurants.length > 1);
  let restaurantIndex = null;
  if (isSequential) {
    const idx = req.body.restaurantIndex;
    if (
      typeof idx !== 'number' ||
      !Number.isInteger(idx) ||
      idx < 0 ||
      idx >= foodCart.restaurants.length
    ) {
      return res.status(400).json({ error: 'Invalid restaurantIndex for sequential Food approval.' });
    }
    restaurantIndex = idx;
  }

  if (sessionRef.approvals[server]?.approved === true) {
    return res.status(409).json({
      error: `${label} cart has already been approved for this plan.`,
    });
  }
  if (
    isSequential &&
    restaurantIndex !== null &&
    sessionRef.approvals.foodKitchens?.[restaurantIndex]?.approved === true
  ) {
    return res.status(409).json({
      error: `Food Kitchen ${restaurantIndex + 1} has already been approved for this plan.`,
    });
  }

  let inFlightSet = approveInFlight.get(sessionRef);
  if (!inFlightSet) {
    inFlightSet = new Set();
    approveInFlight.set(sessionRef, inFlightSet);
  }
  if (inFlightSet.has(server)) {
    return res.status(409).json({
      error: `${label} approval is already in progress.`,
    });
  }

  const mcpStatus = getMcpStatus();
  const serverModes = getServerModes(mcpStatus);
  if (
    isSequential &&
    restaurantIndex !== null &&
    mcpStatus.food.mode === 'live' &&
    foodCart.restaurants[restaurantIndex]?.stageStatus !== 'staged'
  ) {
    return res.status(409).json({
      error: `Food Kitchen ${restaurantIndex + 1} is not currently staged in the live Swiggy Food cart. Stage it first before approving.`,
    });
  }
  const rawResolved = sessionRef.resolvedAddresses?.[server];
  const resolvedAddressId =
    typeof rawResolved === 'string' && rawResolved.trim() ? rawResolved.trim() : null;
  if (mcpStatus[server].mode === 'live' && !resolvedAddressId) {
    return res.status(400).json({
      error:
        'No live Swiggy address resolved from get_addresses. Check your connected account addresses before placing a live order.',
    });
  }
  const addressId =
    mcpStatus[server].mode === 'live' ? resolvedAddressId : plan.input.campusDropPoint;

  const targetRestaurants =
    isSequential && restaurantIndex !== null && foodCart.restaurants[restaurantIndex]
      ? [foodCart.restaurants[restaurantIndex]]
      : foodCart.restaurants;

  const tool = server === 'food' ? 'place_food_order' : 'checkout';
  const args =
    server === 'food'
      ? mcpStatus[server].mode === 'live' && plan.input.address?.source === 'live'
        ? { addressId }
        : {
            addressId,
            restaurants: targetRestaurants.map((r) => ({
              restaurantId: r.restaurantId,
              boxCount: r.boxCount,
              total: r.bill.total,
            })),
            scheduledSlot: foodCart.slot.label,
            totalAmount: targetRestaurants.reduce((s, r) => s + r.bill.total, 0),
          }
      : mcpStatus[server].mode === 'live' && plan.input.address?.source === 'live'
        ? { addressId }
        : {
            addressId,
            storeId: imCart.store.storeId,
            items: imCart.items.map((i) => ({
              spinId: i.spinId,
              skuId: i.skuId,
              quantity: i.quantity,
            })),
            scheduledSlot: imCart.slot.label,
            totalAmount: imCart.bill.total,
          };
  const scheduledSlot = server === 'food' ? foodCart.slot.label : imCart.slot.label;

  inFlightSet.add(server);
  try {
    const trace = [];
    const orderResult = await callMcpTool(server, tool, args, trace);

    if (currentSession !== sessionRef) {
      return res.status(409).json({
        error: 'Plan changed while approval was in progress. Please review the updated plan.',
      });
    }

    const mode = orderResult?.mode || trace[0]?.mode || 'simulated';
    const approvedAt = new Date().toISOString();
    let approval;

    if (mode === 'live') {
      if (server === 'food') {
        const orderIds =
          Array.isArray(orderResult?.orderIds) && orderResult.orderIds.length > 0
            ? orderResult.orderIds
            : null;
        approval = {
          approved: true,
          status: 'ORDER_CONFIRMED',
          mode: 'live',
          orderIds,
          ...(orderResult?.orderIdWarning
            ? { orderIdWarning: orderResult.orderIdWarning }
            : !orderIds
              ? {
                  orderIdWarning:
                    'Live Swiggy MCP response did not include order IDs. Verify in your Swiggy app.',
                }
              : {}),
          scheduledSlot,
          approvedAt,
        };
      } else {
        const orderId =
          typeof orderResult?.orderId === 'string' && orderResult.orderId.trim()
            ? orderResult.orderId.trim()
            : null;
        approval = {
          approved: true,
          status: 'ORDER_CONFIRMED',
          mode: 'live',
          orderId,
          ...(orderResult?.orderIdWarning
            ? { orderIdWarning: orderResult.orderIdWarning }
            : !orderId
              ? {
                  orderIdWarning:
                    'Live Swiggy MCP response did not include an order ID. Verify in your Swiggy app.',
                }
              : {}),
          scheduledSlot,
          approvedAt,
        };
      }
    } else if (mode === 'simulated-fallback') {
      const fallbackError =
        orderResult?.fallbackError ||
        trace[0]?.response?.fallbackError ||
        'Live MCP checkout failed.';
      approval = {
        approved: false,
        status: 'SIMULATED_FALLBACK',
        mode: 'simulated-fallback',
        fallbackError,
        ...(server === 'food'
          ? { orderIds: orderResult?.orderIds ?? null }
          : { orderId: orderResult?.orderId ?? null }),
        scheduledSlot,
        approvedAt,
      };
    } else {
      approval = {
        approved: true,
        status: 'SIMULATED_CONFIRMED',
        mode: 'simulated',
        ...(server === 'food'
          ? {
              orderIds:
                Array.isArray(orderResult?.orderIds) && orderResult.orderIds.length > 0
                  ? orderResult.orderIds
                  : foodCart.restaurants.map(
                      (_, i) => `SWG-FD-${Date.now().toString().slice(-6)}-${i + 1}`,
                    ),
            }
          : {
              orderId: orderResult?.orderId || `SWG-IM-${Date.now().toString().slice(-6)}`,
            }),
        scheduledSlot,
        approvedAt,
      };
    }

    if (isSequential && restaurantIndex !== null) {
      sessionRef.approvals.foodKitchens = {
        ...(sessionRef.approvals.foodKitchens || {}),
        [restaurantIndex]: approval,
      };
      if (approval.approved && foodCart.restaurants[restaurantIndex]) {
        foodCart.restaurants[restaurantIndex].stageStatus = 'ordered';
      }
      const allApproved = foodCart.restaurants.every(
        (_, idx) => sessionRef.approvals.foodKitchens?.[idx]?.approved,
      );
      if (allApproved) {
        sessionRef.approvals.food = {
          approved: true,
          status: approval.status,
          mode: approval.mode,
          orderIds: foodCart.restaurants.flatMap(
            (_, idx) => sessionRef.approvals.foodKitchens[idx]?.orderIds || [],
          ),
          scheduledSlot,
          approvedAt,
        };
      }
    } else {
      sessionRef.approvals[server] = approval;
    }
    appendTrace(sessionRef, trace);
    const updatedServerModes = getServerModes();
    sessionRef.invoicePack = buildInvoicePack(
      sessionRef.plan,
      sessionRef.foodCart,
      sessionRef.imCart,
      sessionRef.approvals,
      updatedServerModes,
    );

    res.json({
      approval,
      trace,
      foodCart: sessionRef.foodCart,
      invoicePack: sessionRef.invoicePack,
      approvals: sessionRef.approvals,
      mcp: getMcpStatus(),
      serverModes: updatedServerModes,
      mcp: getMcpStatus(),
    });
  } catch (err) {
    next(err);
  } finally {
    inFlightSet.delete(server);
  }
}

// Separate human-in-the-loop approval endpoints for Swiggy Food MCP and Instamart MCP.
app.post('/api/cart/food/approve', requireSameOrigin, (req, res, next) =>
  handleCartApprove('food', req, res, next),
);

app.post('/api/cart/im/approve', requireSameOrigin, (req, res, next) =>
  handleCartApprove('im', req, res, next),
);

// Per-server OAuth 2.1 + PKCE flows for live mcp.swiggy.com/food and mcp.swiggy.com/im.
app.get('/api/oauth/:server/start', async (req, res) => {
  const server = req.params.server;
  try {
    assertValidServer(server);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  try {
    const redirectUri = `${resolveOAuthRedirectBase(req)}/api/oauth/${server}/callback`;
    const started = await startOAuthFlow(server, redirectUri);
    const authUrl = started?.authUrl;
    const state = started?.state;
    if (typeof authUrl !== 'string' || !authUrl || typeof state !== 'string' || !state) {
      throw new Error('OAuth initialization did not return a valid authorization URL and state.');
    }
    const secureAttr = redirectUri.startsWith('https:') ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `swiggy_oauth_state_${server}=${encodeURIComponent(state)}; HttpOnly; SameSite=Lax; Path=/api/oauth/${server}/callback; Max-Age=600${secureAttr}`,
    );
    res.redirect(authUrl);
  } catch (err) {
    if (err?.status === 400) {
      return res.status(400).json({ error: err.message });
    }
    res.redirect(
      buildAppRedirect({
        oauthError: `Could not start Swiggy OAuth for ${server}: ${err.message}`,
      }),
    );
  }
});

app.get('/api/oauth/:server/callback', async (req, res) => {
  const server = req.params.server;
  try {
    assertValidServer(server);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const cookieName = `swiggy_oauth_state_${server}`;
  const expectedState = readCookie(req, cookieName);
  const redirectUri = `${resolveOAuthRedirectBase(req)}/api/oauth/${server}/callback`;
  const secureAttr = redirectUri.startsWith('https:') ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${cookieName}=; HttpOnly; SameSite=Lax; Path=/api/oauth/${server}/callback; Max-Age=0${secureAttr}`,
  );

  try {
    const { code, state, error, error_description: errorDescription } = req.query;
    if (typeof error === 'string' && error) {
      const desc =
        typeof errorDescription === 'string' && errorDescription.trim()
          ? `: ${errorDescription.trim().slice(0, 180)}`
          : '';
      return res.redirect(buildAppRedirect({ oauthError: `${error}${desc}` }));
    }
    if (
      typeof code !== 'string' ||
      code.length === 0 ||
      typeof state !== 'string' ||
      state.length === 0
    ) {
      return res.redirect(
        buildAppRedirect({ oauthError: 'Missing or invalid OAuth code or state parameter.' }),
      );
    }
    if (!expectedState) {
      return res.redirect(
        buildAppRedirect({
          oauthError: 'Missing OAuth state cookie. Please restart Connect from this browser.',
        }),
      );
    }
    await completeOAuthFlow(server, code, state, expectedState);
    res.redirect(buildAppRedirect({ connected: server }));
  } catch (err) {
    res.redirect(buildAppRedirect({ oauthError: err.message }));
  }
});

// Option A sequential staging for live Swiggy Food MCP (1 restaurant per cart).
app.post('/api/cart/food/stage/:index', requireSameOrigin, async (req, res, next) => {
  try {
    const index = Number(req.params.index);
    const sessionRef = currentSession;
    const { foodCart, plan } = sessionRef;
    const kitchen = foodCart?.restaurants?.[index];
    if (!Number.isInteger(index) || !kitchen) {
      return res.status(400).json({ error: `Invalid kitchen index: ${req.params.index}` });
    }
    if (!isServerLive('food')) {
      return res.status(400).json({ error: 'Food MCP is not connected.' });
    }
    if (sessionRef.approvals?.foodKitchens?.[index]?.approved === true) {
      return res.status(409).json({
        error: `Food Kitchen ${index + 1} has already been approved for this plan.`,
      });
    }
    if (approveInFlight.get(sessionRef)?.has('food')) {
      return res.status(409).json({ error: 'Food approval is already in progress.' });
    }

    const trace = [];
    const stageRes = await callMcpTool(
      'food',
      'update_food_cart',
      {
        restaurantId: kitchen.restaurantId,
        restaurantName: kitchen.name,
        ...buildLocationArgs(plan.input.address),
        cartItems: kitchen.items.map((i) => ({
          menu_item_id: String(i.menuItemId),
          quantity: i.quantity,
        })),
      },
      trace,
    );
    const ok = trace[0]?.mode === 'live';
    const toolError = ok ? null : trace[0]?.response?.fallbackError || 'Live Food cart staging failed.';

    foodCart.restaurants.forEach((r, idx) => {
      if (idx === index) {
        r.stageStatus = ok ? 'staged' : 'error';
        r.stageError = toolError;
        if (ok) r.liveSwiggyCart = parseLiveFoodCartResponse(stageRes);
      } else if (r.stageStatus === 'staged' && !sessionRef.approvals?.foodKitchens?.[idx]?.approved) {
        r.stageStatus = 'queued';
      }
    });

    appendTrace(sessionRef, trace);
    res.json({ ok, foodCart, trace, stagedIndex: index, toolError, mcp: getMcpStatus() });
  } catch (err) {
    next(err);
  }
});

app.get('/api/mcp/:server/tools', async (req, res) => {
  const server = req.params.server;
  try {
    assertValidServer(server);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  if (!isServerLive(server)) {
    return res.status(400).json({ error: `${server} MCP is not connected.` });
  }
  try {
    const result = await listMcpTools(server);
    res.json({ server, tools: result?.tools || [], raw: result });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.post('/api/oauth/:server/refresh', requireSameOrigin, async (req, res) => {
  const server = req.params.server;
  try {
    assertValidServer(server);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  const ok = await refreshAccessToken(server);
  res.json({ ok, mcp: getMcpStatus() });
});

app.post('/api/oauth/:server/disconnect', requireSameOrigin, (req, res) => {
  try {
    assertValidServer(req.params.server);
    disconnectMcp(req.params.server);
    const { addresses, source: addressSource } = getEffectiveAddresses();
    res.json({ ok: true, mcp: getMcpStatus(), addresses, addressSource });
  } catch (err) {
    const status =
      Number.isInteger(err?.status) && err.status >= 400 && err.status <= 499 ? err.status : 400;
    res.status(status).json({ error: err.message });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

const distDir = path.resolve(__dirname, '../client/dist');
const indexHtml = path.join(distDir, 'index.html');
if (fs.existsSync(indexHtml)) {
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '1y',
      immutable: true,
    }),
  );
  app.use(
    express.static(distDir, {
      setHeaders(res, filePath) {
        if (filePath === indexHtml) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );
  app.get('/{*splat}', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  });
} else {
  console.warn(
    `[server] client/dist/index.html not found at ${indexHtml}. Run "npm run build" to enable single-server static serving.`,
  );
}

app.use((err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status =
    Number.isInteger(err?.status) && err.status >= 400 && err.status <= 499 ? err.status : 500;
  if (status >= 500) {
    console.error('[server] Unhandled error:', err?.message || err);
  }
  const message =
    status >= 500
      ? 'Internal server error.'
      : err?.type === 'entity.parse.failed'
        ? 'Invalid JSON payload.'
        : err?.message || 'Bad request.';
  res.status(status).json({ error: message });
});

function startServer({ port = PORT, host = HOST } = {}) {
  const httpServer = app.listen(port, host, () => {
    const gemini = getGeminiStatus();
    const mcp = getMcpStatus();
    console.log(`Swiggy Campus Concierge API running at http://${host}:${port}`);
    console.log(
      `  Gemini AI:     ${gemini.configured ? `LIVE (${gemini.model})` : 'fallback (GEMINI_API_KEY not set)'}`,
    );
    console.log(`  Food MCP:      ${mcp.food.mode.toUpperCase()} (${mcp.food.endpoint})`);
    console.log(`  Instamart MCP: ${mcp.im.mode.toUpperCase()} (${mcp.im.endpoint})`);
  });

  httpServer.on('error', (err) => {
    if (err?.code === 'EADDRINUSE') {
      console.error(`[server] Port ${port} is already in use on ${host}.`);
    } else {
      console.error(`[server] Failed to start server: ${err?.message || err}`);
    }
    process.exit(1);
  });

  let closing = false;
  const closeGracefully = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`[server] Received ${signal}, shutting down...`);
    const forceTimer = setTimeout(() => {
      console.error('[server] Forced exit after shutdown timeout.');
      process.exit(1);
    }, 5000);
    forceTimer.unref();
    httpServer.close(() => {
      clearTimeout(forceTimer);
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => closeGracefully('SIGTERM'));
  process.on('SIGINT', () => closeGracefully('SIGINT'));
  return httpServer;
}

export { app, startServer };

const isMainModule =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  startServer();
}
