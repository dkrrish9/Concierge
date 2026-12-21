import crypto from 'node:crypto';
import { CAMPUS_ADDRESSES, FOOD_RESTAURANTS, INSTAMART_DARK_STORE, INSTAMART_SKUS } from './catalog.js';

export const MCP_ENDPOINTS = {
  food: 'https://mcp.swiggy.com/food',
  im: 'https://mcp.swiggy.com/im',
};

const OAUTH_ORIGIN = 'https://mcp.swiggy.com';

// Separate per-server session storage — matches Swiggy's isolated Food vs Instamart logins.
const sessions = {
  food: {
    accessToken: process.env.SWIGGY_FOOD_ACCESS_TOKEN || null,
    refreshToken: null,
    mcpSessionId: null,
    clientId: null,
    connectedAt: process.env.SWIGGY_FOOD_ACCESS_TOKEN ? new Date().toISOString() : null,
  },
  im: {
    accessToken: process.env.SWIGGY_IM_ACCESS_TOKEN || null,
    refreshToken: null,
    mcpSessionId: null,
    clientId: null,
    connectedAt: process.env.SWIGGY_IM_ACCESS_TOKEN ? new Date().toISOString() : null,
  },
};

const pendingPkce = new Map();

export function getMcpStatus() {
  return {
    food: {
      endpoint: MCP_ENDPOINTS.food,
      mode: sessions.food.accessToken ? 'live' : 'simulated',
      connected: Boolean(sessions.food.accessToken),
      connectedAt: sessions.food.connectedAt,
    },
    im: {
      endpoint: MCP_ENDPOINTS.im,
      mode: sessions.im.accessToken ? 'live' : 'simulated',
      connected: Boolean(sessions.im.accessToken),
      connectedAt: sessions.im.connectedAt,
    },
  };
}

export function disconnectMcp(server) {
  if (!sessions[server]) throw new Error(`Unknown MCP server: ${server}`);
  sessions[server] = {
    accessToken: null,
    refreshToken: null,
    mcpSessionId: null,
    clientId: sessions[server].clientId,
    connectedAt: null,
  };
}

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function discoverOAuth() {
  const res = await fetch(`${OAUTH_ORIGIN}/.well-known/oauth-authorization-server`);
  if (!res.ok) throw new Error(`OAuth metadata discovery failed (${res.status})`);
  return res.json();
}

// Real OAuth 2.1 + PKCE (S256) + Dynamic Client Registration (RFC 7591) for mcp.swiggy.com.
export async function startOAuthFlow(server, redirectUri) {
  if (!MCP_ENDPOINTS[server]) throw new Error(`Unknown MCP server: ${server}`);
  const meta = await discoverOAuth();
  const registrationEndpoint = meta.registration_endpoint || `${OAUTH_ORIGIN}/auth/register`;
  const authorizationEndpoint = meta.authorization_endpoint || `${OAUTH_ORIGIN}/auth/authorize`;
  const tokenEndpoint = meta.token_endpoint || `${OAUTH_ORIGIN}/auth/token`;

  if (!sessions[server].clientId) {
    const regRes = await fetch(registrationEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: `Swiggy Campus Concierge (${server.toUpperCase()})`,
        redirect_uris: [redirectUri],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
    });
    if (!regRes.ok) {
      throw new Error(`Dynamic client registration failed (${regRes.status}): ${await regRes.text()}`);
    }
    const reg = await regRes.json();
    sessions[server].clientId = reg.client_id;
  }

  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  const state = base64Url(crypto.randomBytes(16));

  pendingPkce.set(state, {
    server,
    codeVerifier,
    redirectUri,
    tokenEndpoint,
    createdAt: Date.now(),
  });

  const url = new URL(authorizationEndpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', sessions[server].clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('scope', 'mcp:tools');
  url.searchParams.set('state', state);

  return url.toString();
}

export async function completeOAuthFlow(server, code, state) {
  const entry = pendingPkce.get(state);
  if (!entry || entry.server !== server) {
    throw new Error('Invalid or expired OAuth state.');
  }
  pendingPkce.delete(state);

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: entry.redirectUri,
    client_id: sessions[server].clientId,
    code_verifier: entry.codeVerifier,
  });

  const res = await fetch(entry.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    throw new Error(`Token exchange failed (${res.status}): ${await res.text()}`);
  }
  const tokens = await res.json();
  sessions[server].accessToken = tokens.access_token;
  sessions[server].refreshToken = tokens.refresh_token || null;
  sessions[server].connectedAt = new Date().toISOString();
  sessions[server].mcpSessionId = null;
}

function parseStreamableResponse(text, contentType) {
  if (contentType?.includes('text/event-stream')) {
    const dataLines = text
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    const last = dataLines[dataLines.length - 1];
    return last ? JSON.parse(last) : null;
  }
  return text ? JSON.parse(text) : null;
}

async function liveJsonRpcCall(server, method, params) {
  const sess = sessions[server];
  const endpoint = MCP_ENDPOINTS[server];
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    Authorization: `Bearer ${sess.accessToken}`,
  };
  if (sess.mcpSessionId) headers['Mcp-Session-Id'] = sess.mcpSessionId;

  const payload = { jsonrpc: '2.0', id: crypto.randomUUID(), method, params };
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const sid = res.headers.get('mcp-session-id');
  if (sid) sess.mcpSessionId = sid;

  if (!res.ok) {
    throw new Error(`MCP ${server} HTTP ${res.status}: ${await res.text()}`);
  }
  const parsed = parseStreamableResponse(await res.text(), res.headers.get('content-type'));
  if (parsed?.error) throw new Error(parsed.error.message || JSON.stringify(parsed.error));
  return parsed?.result ?? parsed;
}

async function ensureLiveSession(server) {
  if (sessions[server].mcpSessionId) return;
  await liveJsonRpcCall(server, 'initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'swiggy-campus-concierge', version: '1.0.0' },
  });
}

// Simulated handlers follow real Swiggy MCP tool names so trace logs match live wire schemas.
function simulateTool(server, tool, args = {}) {
  if (server === 'food') {
    switch (tool) {
      case 'get_addresses':
        return { addresses: CAMPUS_ADDRESSES };
      case 'search_restaurants': {
        const tier = args.tier;
        const list = FOOD_RESTAURANTS.filter((r) => !tier || r.tier === tier);
        return {
          addressId: args.addressId,
          query: args.query || 'bulk meal box biryani thali',
          restaurants: list.map((r) => ({
            restaurantId: r.restaurantId,
            name: r.name,
            cuisine: r.cuisine,
            rating: r.rating,
            distanceKm: r.distanceKm,
            availabilityStatus: r.availabilityStatus,
            maxBoxesPerSlot: r.maxBoxesPerSlot,
          })),
        };
      }
      case 'get_restaurant_menu': {
        const r = FOOD_RESTAURANTS.find((x) => x.restaurantId === args.restaurantId) || FOOD_RESTAURANTS[0];
        return {
          restaurantId: r.restaurantId,
          name: r.name,
          categories: [{ title: 'Bulk Event Meal Boxes', items: [r.vegBox, r.nonVegBox] }],
        };
      }
      case 'update_food_cart':
      case 'get_food_cart':
        return {
          status: 'STAGED',
          restaurantSplitCount: args.restaurants?.length || 1,
          totalBoxes: args.totalBoxes,
          billTotal: args.billTotal,
          scheduledSlot: args.scheduledSlot,
        };
      case 'fetch_food_coupons':
        return {
          coupons: [
            { code: 'CAMPUSBULK', note: 'Bulk delivery waiver applied on orders >= ₹5,000' },
          ],
        };
      case 'place_food_order': {
        const orderIds = (args.restaurants || []).map(
          (_, i) => `SWG-FD-${Date.now().toString().slice(-6)}-${i + 1}`,
        );
        return { status: 'ORDER_CONFIRMED', orderIds, scheduledSlot: args.scheduledSlot };
      }
      default:
        return { ok: true, tool, args };
    }
  }

  // Instamart MCP
  switch (tool) {
    case 'get_addresses':
      return { addresses: CAMPUS_ADDRESSES };
    case 'search_products':
      return {
        addressId: args.addressId,
        storeId: INSTAMART_DARK_STORE.storeId,
        query: args.query || 'water bottles juice snacks plates cups cutlery',
        products: INSTAMART_SKUS.map((s) => ({
          spinId: s.spinId,
          skuId: s.skuId,
          name: s.name,
          price: s.price,
          packSize: s.packSize,
          inStock: s.stock > 0,
        })),
      };
    case 'update_cart':
    case 'get_cart':
      return {
        status: 'STAGED',
        storeId: INSTAMART_DARK_STORE.storeId,
        skuCount: args.items?.length || 0,
        billTotal: args.billTotal,
        scheduledSlot: args.scheduledSlot,
      };
    case 'checkout':
      return {
        status: 'ORDER_CONFIRMED',
        orderId: `SWG-IM-${Date.now().toString().slice(-6)}`,
        scheduledSlot: args.scheduledSlot,
      };
    default:
      return { ok: true, tool, args };
  }
}

export async function callMcpTool(server, tool, args, trace) {
  const started = Date.now();
  const isLive = Boolean(sessions[server]?.accessToken);
  const endpoint = MCP_ENDPOINTS[server];
  let mode = isLive ? 'live' : 'simulated';
  let result;
  let error = null;

  if (isLive) {
    try {
      await ensureLiveSession(server);
      result = await liveJsonRpcCall(server, 'tools/call', { name: tool, arguments: args });
    } catch (err) {
      // Surface live failure transparently and degrade to simulation for the demo.
      error = err.message;
      mode = 'simulated-fallback';
      result = simulateTool(server, tool, args);
    }
  } else {
    result = simulateTool(server, tool, args);
  }

  trace.push({
    id: `${server}-${trace.length + 1}`,
    server,
    endpoint: endpoint.replace('https://', ''),
    mode,
    method: 'tools/call',
    tool,
    request: { jsonrpc: '2.0', method: 'tools/call', params: { name: tool, arguments: args } },
    response: error ? { fallbackError: error, result } : result,
    durationMs: Math.max(8, Date.now() - started),
    timestamp: new Date().toISOString(),
  });

  return result;
}
