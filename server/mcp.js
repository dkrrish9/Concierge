import crypto from 'node:crypto';
import { CAMPUS_ADDRESSES, FOOD_RESTAURANTS, INSTAMART_DARK_STORE, INSTAMART_SKUS } from './catalog.js';

export const MCP_ENDPOINTS = {
  food: 'https://mcp.swiggy.com/food',
  im: 'https://mcp.swiggy.com/im',
};

const OAUTH_ORIGIN = 'https://mcp.swiggy.com';
const FETCH_TIMEOUT_MS = 10_000;
const DISCONNECT_TIMEOUT_MS = 3_000;
const PKCE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_PKCE = 100;
const MAX_ERROR_LEN = 200;

function readEnvToken(name) {
  const val = process.env[name]?.trim();
  return val || null;
}

const initialFoodToken = readEnvToken('SWIGGY_FOOD_ACCESS_TOKEN');
const initialImToken = readEnvToken('SWIGGY_IM_ACCESS_TOKEN');

export function decodeJwtExpiryMs(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof payload?.exp === 'number' && Number.isFinite(payload.exp) && payload.exp > 0) {
      return Math.round(payload.exp * 1000);
    }
  } catch {
    return null;
  }
  return null;
}

function computeTokenExpiresAt(tokens, now = Date.now()) {
  const jwtExp = decodeJwtExpiryMs(tokens?.access_token);
  if (jwtExp !== null) return jwtExp;
  const expiresIn = tokens?.expires_in;
  if (expiresIn !== undefined && expiresIn !== null && expiresIn !== '') {
    const secs = Number(expiresIn);
    if (Number.isFinite(secs) && secs > 0) {
      return now + Math.round(secs * 1000);
    }
  }
  return null;
}

function isTokenExpired(sess, now = Date.now()) {
  return Boolean(sess?.expiresAt && now >= sess.expiresAt);
}

// Separate per-server session storage — matches Swiggy's isolated Food vs Instamart logins.
const sessions = {
  food: {
    accessToken: initialFoodToken,
    refreshToken: null,
    tokenEndpoint: null,
    expiresAt: initialFoodToken ? decodeJwtExpiryMs(initialFoodToken) : null,
    expired: false,
    mcpSessionId: null,
    initialized: false,
    clientId: null,
    registeredRedirectUri: null,
    connectedAt: initialFoodToken ? new Date().toISOString() : null,
  },
  im: {
    accessToken: initialImToken,
    refreshToken: null,
    tokenEndpoint: null,
    expiresAt: initialImToken ? decodeJwtExpiryMs(initialImToken) : null,
    expired: false,
    mcpSessionId: null,
    initialized: false,
    clientId: null,
    registeredRedirectUri: null,
    connectedAt: initialImToken ? new Date().toISOString() : null,
  },
};

const pendingPkce = new Map();
const dcrInFlight = new Map();
const refreshInFlight = new Map();
const IS_TEST_ENV =
  process.execArgv.includes('--test') || Boolean(process.env.NODE_TEST_CONTEXT);
const MIN_LIVE_CALL_GAP_MS = IS_TEST_ENV ? 0 : 550;
const LIVE_SEARCH_TTL_MS = 5 * 60 * 1000;
const liveSearchCache = new Map();
let liveAddresses = [];
let liveAddressMeta = { source: 'simulated', liveCount: 0, server: null };
let liveCallQueue = Promise.resolve();
let lastLiveCallAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueLiveRequest(fn) {
  const run = liveCallQueue.then(async () => {
    const waitMs = Math.max(0, MIN_LIVE_CALL_GAP_MS - (Date.now() - lastLiveCallAt));
    if (waitMs > 0) await sleep(waitMs);
    try {
      return await fn();
    } finally {
      lastLiveCallAt = Date.now();
    }
  });
  liveCallQueue = run.catch(() => {});
  return run;
}

export function isServerLive(server) {
  const sess = sessions[server];
  if (!sess?.accessToken) return false;
  if (isTokenExpired(sess) && !sess.refreshToken) {
    clearAuthSession(server, { markExpired: true });
    return false;
  }
  return true;
}

export function getCachedLiveSearch(key) {
  const entry = liveSearchCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > LIVE_SEARCH_TTL_MS) {
    liveSearchCache.delete(key);
    return null;
  }
  return entry.value;
}

export function setCachedLiveSearch(key, value) {
  liveSearchCache.set(key, { value, cachedAt: Date.now() });
}

export function clearLiveSearchCache(prefix = '') {
  if (!prefix) {
    liveSearchCache.clear();
    return;
  }
  for (const k of liveSearchCache.keys()) {
    if (k.startsWith(prefix)) liveSearchCache.delete(k);
  }
}

export function hasLiveAddressesLoaded() {
  return liveAddressMeta.source === 'live' || liveAddressMeta.source === 'live-empty';
}

export function getEffectiveAddresses() {
  if (!sessions.food.accessToken && !sessions.im.accessToken) {
    return { addresses: CAMPUS_ADDRESSES, source: 'simulated', liveCount: 0 };
  }
  if (liveAddresses.length > 0) {
    return { addresses: liveAddresses, source: 'live', liveCount: liveAddresses.length };
  }
  return {
    addresses: CAMPUS_ADDRESSES,
    source: liveAddressMeta.source === 'live-empty' ? 'live-empty' : 'simulated',
    liveCount: 0,
  };
}

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeText(text, maxLen = MAX_ERROR_LEN) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function assertServer(server) {
  if (typeof server !== 'string' || !Object.hasOwn(MCP_ENDPOINTS, server)) {
    throw httpError(`Unknown MCP server: ${String(server)}`, 400);
  }
}

function clearAuthSession(server, { markExpired = false } = {}) {
  const sess = sessions[server];
  sess.accessToken = null;
  sess.refreshToken = null;
  sess.tokenEndpoint = null;
  sess.expiresAt = null;
  sess.expired = Boolean(markExpired);
  sess.mcpSessionId = null;
  sess.initialized = false;
  sess.connectedAt = null;
  clearLiveSearchCache(`${server}:`);
  if ((!sessions.food.accessToken && !sessions.im.accessToken) || liveAddressMeta.server === server) {
    liveAddresses = [];
    liveAddressMeta = { source: 'simulated', liveCount: 0, server: null };
  }
}

function prunePendingPkce(now = Date.now()) {
  for (const [key, entry] of pendingPkce) {
    if (now - entry.createdAt > PKCE_TTL_MS) {
      pendingPkce.delete(key);
    }
  }
}

function assertTrustedOAuthUrl(raw, label) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error(`OAuth discovery returned invalid ${label}.`);
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`OAuth discovery returned unparseable ${label}.`);
  }
  if (parsed.protocol !== 'https:' || parsed.origin !== OAUTH_ORIGIN) {
    throw new Error(`OAuth discovery returned untrusted ${label} origin.`);
  }
  return parsed.toString();
}

function assertRedirectUri(redirectUri) {
  if (typeof redirectUri !== 'string' || !redirectUri.trim()) {
    throw httpError('Invalid OAuth redirectUri.', 400);
  }
  let parsed;
  try {
    parsed = new URL(redirectUri);
  } catch {
    throw httpError('Invalid OAuth redirectUri.', 400);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw httpError('Invalid OAuth redirectUri protocol.', 400);
  }
  return parsed.toString();
}

function formatServerStatus(server, now = Date.now()) {
  const sess = sessions[server];
  if (sess.accessToken && isTokenExpired(sess, now) && !sess.refreshToken) {
    clearAuthSession(server, { markExpired: true });
  }
  return {
    endpoint: MCP_ENDPOINTS[server],
    mode: sess.accessToken ? 'live' : 'simulated',
    connected: Boolean(sess.accessToken),
    connectedAt: sess.connectedAt,
    expiresAt: sess.expiresAt ? new Date(sess.expiresAt).toISOString() : null,
    expiresInSeconds: sess.expiresAt ? Math.max(0, Math.floor((sess.expiresAt - now) / 1000)) : null,
    expired: Boolean(sess.expired),
    canRefresh: Boolean(sess.refreshToken),
  };
}

export function getMcpStatus() {
  const now = Date.now();
  return {
    food: formatServerStatus('food', now),
    im: formatServerStatus('im', now),
  };
}

export function disconnectMcp(server) {
  assertServer(server);
  for (const [key, entry] of pendingPkce) {
    if (entry.server === server) pendingPkce.delete(key);
  }

  const prev = sessions[server];
  const prevToken = prev.accessToken;
  const prevRefresh = prev.refreshToken;
  const prevSessionId = prev.mcpSessionId;
  const prevClientId = prev.clientId;

  clearAuthSession(server, { markExpired: false });

  // Best-effort MCP Streamable HTTP session termination without blocking local disconnect.
  if (prevToken && prevSessionId) {
    fetch(MCP_ENDPOINTS[server], {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${prevToken}`,
        'Mcp-Session-Id': prevSessionId,
      },
      signal: AbortSignal.timeout(DISCONNECT_TIMEOUT_MS),
    }).catch(() => {});
  }

  // Best-effort OAuth token revocation via Swiggy /auth/logout without blocking local disconnect.
  if (prevToken) {
    fetch(`${OAUTH_ORIGIN}/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${prevToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(prevRefresh ? { refresh_token: prevRefresh } : {}),
        ...(prevClientId ? { client_id: prevClientId } : {}),
      }),
      signal: AbortSignal.timeout(DISCONNECT_TIMEOUT_MS),
    }).catch(() => {});
  }
}

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function discoverOAuth() {
  const res = await fetch(`${OAUTH_ORIGIN}/.well-known/oauth-authorization-server`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`OAuth metadata discovery failed (${res.status}): ${sanitizeText(await res.text())}`);
  }
  const meta = await res.json();
  if (meta?.issuer !== undefined) {
    if (typeof meta.issuer !== 'string') {
      throw new Error('OAuth discovery issuer mismatch.');
    }
    let parsedIssuer;
    try {
      parsedIssuer = new URL(meta.issuer);
    } catch {
      throw new Error('OAuth discovery issuer mismatch.');
    }
    const normalizedIssuerPath = parsedIssuer.pathname.replace(/\/+$/, '');
    if (
      parsedIssuer.protocol !== 'https:' ||
      parsedIssuer.origin !== OAUTH_ORIGIN ||
      (normalizedIssuerPath !== '' && normalizedIssuerPath !== '/auth')
    ) {
      throw new Error('OAuth discovery issuer mismatch.');
    }
  }
  return {
    registrationEndpoint: assertTrustedOAuthUrl(
      meta?.registration_endpoint || `${OAUTH_ORIGIN}/auth/register`,
      'registration_endpoint',
    ),
    authorizationEndpoint: assertTrustedOAuthUrl(
      meta?.authorization_endpoint || `${OAUTH_ORIGIN}/auth/authorize`,
      'authorization_endpoint',
    ),
    tokenEndpoint: assertTrustedOAuthUrl(
      meta?.token_endpoint || `${OAUTH_ORIGIN}/auth/token`,
      'token_endpoint',
    ),
  };
}

async function ensureClientId(server, registrationEndpoint, redirectUri) {
  const sess = sessions[server];
  if (sess.clientId && sess.registeredRedirectUri === redirectUri) {
    return sess.clientId;
  }

  const existing = dcrInFlight.get(server);
  if (existing && existing.redirectUri === redirectUri) {
    return existing.promise;
  }
  if (existing) {
    await existing.promise.catch(() => {});
    if (sess.clientId && sess.registeredRedirectUri === redirectUri) {
      return sess.clientId;
    }
  }

  const promise = (async () => {
    const regRes = await fetch(registrationEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      body: JSON.stringify({
        client_name: `Swiggy Campus Concierge (${server.toUpperCase()})`,
        redirect_uris: [redirectUri],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
    });
    if (!regRes.ok) {
      throw new Error(
        `Dynamic client registration failed (${regRes.status}): ${sanitizeText(await regRes.text())}`,
      );
    }
    const reg = await regRes.json();
    if (typeof reg?.client_id !== 'string' || !reg.client_id.trim()) {
      throw new Error('Dynamic client registration returned an invalid client_id.');
    }
    sess.clientId = reg.client_id.trim();
    sess.registeredRedirectUri = redirectUri;
    return sess.clientId;
  })().finally(() => {
    if (dcrInFlight.get(server)?.promise === promise) {
      dcrInFlight.delete(server);
    }
  });

  dcrInFlight.set(server, { redirectUri, promise });
  return promise;
}

// Real OAuth 2.1 + PKCE (S256) + Dynamic Client Registration (RFC 7591) for mcp.swiggy.com.
export async function startOAuthFlow(server, redirectUri) {
  assertServer(server);
  const safeRedirectUri = assertRedirectUri(redirectUri);
  const { registrationEndpoint, authorizationEndpoint, tokenEndpoint } = await discoverOAuth();
  const clientId = await ensureClientId(server, registrationEndpoint, safeRedirectUri);

  const now = Date.now();
  prunePendingPkce(now);
  while (pendingPkce.size >= MAX_PENDING_PKCE) {
    const oldestKey = pendingPkce.keys().next().value;
    if (oldestKey === undefined) break;
    pendingPkce.delete(oldestKey);
  }

  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  const state = base64Url(crypto.randomBytes(16));

  pendingPkce.set(state, {
    server,
    codeVerifier,
    redirectUri: safeRedirectUri,
    clientId,
    tokenEndpoint,
    createdAt: now,
  });

  const url = new URL(authorizationEndpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', safeRedirectUri);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('scope', 'mcp:tools');
  url.searchParams.set('state', state);

  return { authUrl: url.toString(), state };
}

export async function completeOAuthFlow(server, code, state, expectedState) {
  assertServer(server);
  const now = Date.now();
  prunePendingPkce(now);

  if (typeof code !== 'string' || !code.trim() || typeof state !== 'string' || !state.length) {
    throw httpError('Missing or invalid OAuth code or state.', 400);
  }
  if (
    typeof expectedState !== 'string' ||
    !expectedState.length ||
    !timingSafeEqualStr(state, expectedState)
  ) {
    throw httpError('Missing or invalid OAuth state cookie.', 400);
  }

  const entry = pendingPkce.get(state);
  if (!entry || entry.server !== server || now - entry.createdAt > PKCE_TTL_MS) {
    if (entry && now - entry.createdAt > PKCE_TTL_MS) pendingPkce.delete(state);
    throw httpError('Invalid or expired OAuth state.', 400);
  }
  pendingPkce.delete(state);

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: code.trim(),
    redirect_uri: entry.redirectUri,
    client_id: entry.clientId,
    code_verifier: entry.codeVerifier,
  });

  const res = await fetch(entry.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    body,
  });
  if (!res.ok) {
    throw new Error(`Token exchange failed (${res.status}): ${sanitizeText(await res.text())}`);
  }
  const tokens = await res.json();
  if (typeof tokens?.access_token !== 'string' || !tokens.access_token.trim()) {
    throw new Error('Token exchange returned an invalid access_token.');
  }

  sessions[server].accessToken = tokens.access_token.trim();
  sessions[server].refreshToken =
    typeof tokens.refresh_token === 'string' && tokens.refresh_token.trim()
      ? tokens.refresh_token.trim()
      : null;
  sessions[server].tokenEndpoint = entry.tokenEndpoint;
  sessions[server].expiresAt = computeTokenExpiresAt(tokens);
  sessions[server].expired = false;
  sessions[server].connectedAt = new Date().toISOString();
  sessions[server].mcpSessionId = null;
  sessions[server].initialized = false;
  if (!IS_TEST_ENV) {
    await syncLiveAddresses(server).catch(() => {});
  }
}

export async function refreshAccessToken(server) {
  assertServer(server);
  if (refreshInFlight.has(server)) {
    return refreshInFlight.get(server);
  }
  const sess = sessions[server];
  if (!sess.refreshToken) {
    return false;
  }

  const refreshToken = sess.refreshToken;
  const tokenEndpoint = sess.tokenEndpoint || `${OAUTH_ORIGIN}/auth/token`;
  const clientId = sess.clientId;

  const promise = (async () => {
    try {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        ...(clientId ? { client_id: clientId } : {}),
      });
      const res = await fetch(tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        body,
      });
      if (!res.ok) {
        clearAuthSession(server, { markExpired: true });
        return false;
      }
      const tokens = await res.json();
      if (typeof tokens?.access_token !== 'string' || !tokens.access_token.trim()) {
        clearAuthSession(server, { markExpired: true });
        return false;
      }
      sess.accessToken = tokens.access_token.trim();
      if (typeof tokens.refresh_token === 'string' && tokens.refresh_token.trim()) {
        sess.refreshToken = tokens.refresh_token.trim();
      }
      sess.expiresAt = computeTokenExpiresAt(tokens);
      sess.expired = false;
      sess.connectedAt = sess.connectedAt || new Date().toISOString();
      sess.mcpSessionId = null;
      sess.initialized = false;
      return true;
    } catch {
      clearAuthSession(server, { markExpired: true });
      return false;
    }
  })().finally(() => {
    if (refreshInFlight.get(server) === promise) {
      refreshInFlight.delete(server);
    }
  });

  refreshInFlight.set(server, promise);
  return promise;
}

function idsMatch(a, b) {
  if (a === undefined || a === null || b === undefined || b === null) return false;
  return a === b || String(a) === String(b);
}

function parseSseBlock(block, expectedId) {
  const dataLines = [];
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''));
    }
  }
  if (!dataLines.length) return null;
  const payload = dataLines.join('\n').trim();
  if (!payload || payload === '[DONE]') return null;
  try {
    const msg = JSON.parse(payload);
    if (isPlainObject(msg) && idsMatch(msg.id, expectedId)) {
      return msg;
    }
  } catch {
    return null;
  }
  return null;
}

async function readSseForId(res, expectedId) {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: true });
      } else if (done) {
        buffer += decoder.decode();
      }

      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : (blocks.pop() ?? '');

      for (const block of blocks) {
        const parsed = parseSseBlock(block, expectedId);
        if (parsed !== null) {
          await reader.cancel().catch(() => {});
          return parsed;
        }
      }

      if (done) {
        if (buffer.trim()) {
          const parsed = parseSseBlock(buffer, expectedId);
          if (parsed !== null) return parsed;
        }
        return null;
      }
    }
  } finally {
    reader.releaseLock?.();
  }
}

async function parseStreamableResponse(res, expectedId) {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/event-stream')) {
    return readSseForId(res, expectedId);
  }
  const text = await res.text();
  if (!text.trim()) return null;
  return JSON.parse(text);
}

function extractMcpText(result) {
  if (!Array.isArray(result?.content)) return '';
  return result.content
    .filter((item) => item?.type === 'text' && typeof item.text === 'string')
    .map((item) => item.text)
    .join('\n')
    .trim();
}

function extractCandidateObjects(result) {
  const candidates = [];
  if (isPlainObject(result)) candidates.push(result);
  if (isPlainObject(result?.structuredContent)) candidates.push(result.structuredContent);
  if (Array.isArray(result?.content)) {
    for (const item of result.content) {
      if (item?.type === 'text' && typeof item.text === 'string') {
        try {
          const parsed = JSON.parse(item.text);
          if (isPlainObject(parsed) || Array.isArray(parsed)) candidates.push(parsed);
        } catch {
          // Non-JSON text block; ignore.
        }
      }
    }
  }
  return candidates;
}

export function extractMcpPayload(result) {
  if (result?.structuredContent !== undefined) return result.structuredContent;
  if (Array.isArray(result?.content)) {
    const text = result.content
      .filter((c) => c?.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n')
      .trim();
    if (!text) return result;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return result;
}

export function normalizeSwiggyAddresses(result) {
  const rawList = extractAddresses(result);
  return rawList.map((a) => {
    const line =
      [a.addressLine, a.addressLine2, a.area || a.locality, a.city]
        .filter(Boolean)
        .join(', ') ||
      a.address ||
      a.fullAddress ||
      a.deliveryAddress ||
      'Saved Swiggy Address';
    return {
      addressId: a.addressId,
      label:
        a.annotation ||
        a.addressTag ||
        a.tag ||
        a.label ||
        a.addressCategory ||
        'Saved Swiggy Address',
      line,
      landmark: a.landmark || '',
      lat: Number(a.lat ?? a.latitude) || null,
      lng: Number(a.lng ?? a.longitude) || null,
      source: 'live',
    };
  });
}

export function updateLiveAddressesFromResult(server, result) {
  const normalized = normalizeSwiggyAddresses(result);
  liveAddresses = normalized;
  liveAddressMeta = {
    source: normalized.length ? 'live' : 'live-empty',
    liveCount: normalized.length,
    server,
  };
  return getEffectiveAddresses();
}

export async function syncLiveAddresses(preferredServer = null) {
  const server =
    preferredServer && sessions[preferredServer]?.accessToken
      ? preferredServer
      : sessions.im.accessToken
        ? 'im'
        : sessions.food.accessToken
          ? 'food'
          : null;
  if (!server) {
    liveAddresses = [];
    liveAddressMeta = { source: 'simulated', liveCount: 0, server: null };
    return getEffectiveAddresses();
  }
  try {
    await ensureLiveSession(server);
    const res = await liveJsonRpcCall(server, 'tools/call', {
      name: 'get_addresses',
      arguments: { page: 1, pageSize: 10 },
    });
    if (res?.isError !== true && res?.structuredContent?.success !== false) {
      return updateLiveAddressesFromResult(server, res);
    }
  } catch {
    // Keep existing effective addresses on transient error.
  }
  return getEffectiveAddresses();
}

export async function listMcpTools(server) {
  assertServer(server);
  if (!sessions[server]?.accessToken) {
    throw httpError(`${server} MCP is not connected.`, 400);
  }
  await ensureLiveSession(server);
  return liveJsonRpcCall(server, 'tools/list', {});
}

export function extractAddresses(result) {
  for (const candidate of extractCandidateObjects(result)) {
    const list = Array.isArray(candidate)
      ? candidate
      : Array.isArray(candidate?.addresses)
        ? candidate.addresses
        : Array.isArray(candidate?.data?.addresses)
          ? candidate.data.addresses
          : null;
    if (!list) continue;
    const normalized = list
      .filter((entry) => isPlainObject(entry))
      .map((entry) => {
        const rawId = entry.addressId ?? entry.address_id ?? entry.id;
        return typeof rawId === 'string' && rawId.trim()
          ? { ...entry, addressId: rawId.trim() }
          : null;
      })
      .filter(Boolean);
    if (normalized.length) return normalized;
  }
  return [];
}

function extractLiveOrderIds(server, result) {
  const warning = 'Live MCP response did not include an order ID — verify in the Swiggy app.';
  const candidates = extractCandidateObjects(result);

  if (server === 'food') {
    for (const obj of candidates) {
      if (Array.isArray(obj?.orderIds) && obj.orderIds.length) {
        const ids = obj.orderIds.map((id) => String(id).trim()).filter(Boolean);
        if (ids.length) return { orderIds: ids, warning: null };
      }
      if (Array.isArray(obj?.orders) && obj.orders.length) {
        const ids = obj.orders
          .map((o) => o?.orderId ?? o?.order_id ?? o?.id)
          .filter((id) => id !== undefined && id !== null && String(id).trim())
          .map((id) => String(id).trim());
        if (ids.length) return { orderIds: ids, warning: null };
      }
      const single = obj?.orderId ?? obj?.order_id ?? obj?.data?.orderId ?? obj?.data?.order_id;
      if (single !== undefined && single !== null && String(single).trim()) {
        return { orderIds: [String(single).trim()], warning: null };
      }
    }
    return { orderIds: null, warning };
  }

  for (const obj of candidates) {
    const single = obj?.orderId ?? obj?.order_id ?? obj?.data?.orderId ?? obj?.data?.order_id;
    if (single !== undefined && single !== null && String(single).trim()) {
      return { orderId: String(single).trim(), warning: null };
    }
    if (Array.isArray(obj?.orderIds) && obj.orderIds.length) {
      const first = String(obj.orderIds[0]).trim();
      if (first) return { orderId: first, warning: null };
    }
  }
  return { orderId: null, warning };
}

function buildLiveHeaders(server) {
  const sess = sessions[server];
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    Authorization: `Bearer ${sess.accessToken}`,
  };
  if (sess.mcpSessionId) headers['Mcp-Session-Id'] = sess.mcpSessionId;
  return headers;
}

async function sendInitializedNotification(server) {
  const sess = sessions[server];
  const res = await fetch(MCP_ENDPOINTS[server], {
    method: 'POST',
    headers: buildLiveHeaders(server),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
  });
  if (res.status === 401) {
    clearAuthSession(server);
    throw new Error(`MCP ${server} HTTP 401: Unauthorized (session cleared).`);
  }
  if (res.status === 404 && sess.mcpSessionId) {
    sess.mcpSessionId = null;
    sess.initialized = false;
    throw new Error(`MCP ${server} session expired during initialization.`);
  }
  if (!res.ok) {
    throw new Error(
      `MCP ${server} notifications/initialized HTTP ${res.status}: ${sanitizeText(await res.text())}`,
    );
  }
  const sid = res.headers.get('mcp-session-id');
  if (sid) sess.mcpSessionId = sid;
}

async function liveJsonRpcCall(
  server,
  method,
  params,
  { allowRetry = true, allowAuthRefresh = true, skipQueue = false } = {},
) {
  assertServer(server);
  const execute = async () => {
    const sess = sessions[server];
    const endpoint = MCP_ENDPOINTS[server];
    const requestId = crypto.randomUUID();
    const payload = { jsonrpc: '2.0', id: requestId, method, params };
    const hadSession = Boolean(sess.mcpSessionId);

    // Proactively refresh if token is within 10s of expiry (or already expired).
    if (isTokenExpired(sess, Date.now() + 10_000)) {
      if (allowAuthRefresh && sess.refreshToken) {
        const refreshed = await refreshAccessToken(server);
        if (!refreshed) {
          throw new Error(`MCP ${server} token expired (refresh failed; session cleared).`);
        }
        if (method !== 'initialize') {
          await ensureLiveSession(server, { skipQueue: true });
        }
        return liveJsonRpcCall(server, method, params, {
          allowRetry,
          allowAuthRefresh: false,
          skipQueue: true,
        });
      }
      if (isTokenExpired(sess)) {
        clearAuthSession(server, { markExpired: true });
        throw new Error(`MCP ${server} token expired (session cleared).`);
      }
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: buildLiveHeaders(server),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        body: JSON.stringify(payload),
      });

      if (res.status === 429 && attempt < 2) {
        await res.body?.cancel().catch(() => {});
        const retryHeader = Number(res.headers.get('retry-after'));
        const delayMs =
          Number.isFinite(retryHeader) && retryHeader > 0
            ? Math.min(5000, Math.max(1000, retryHeader * 1000))
            : 1500 * (attempt + 1);
        await sleep(delayMs);
        lastLiveCallAt = Date.now();
        continue;
      }

      if (res.status === 401) {
        await res.body?.cancel().catch(() => {});
        if (allowAuthRefresh && sess.refreshToken) {
          const refreshed = await refreshAccessToken(server);
          if (refreshed) {
            if (method !== 'initialize') {
              await ensureLiveSession(server, { skipQueue: true });
            }
            return liveJsonRpcCall(server, method, params, {
              allowRetry,
              allowAuthRefresh: false,
              skipQueue: true,
            });
          }
        }
        clearAuthSession(server, { markExpired: true });
        throw new Error(`MCP ${server} HTTP 401: Unauthorized (session cleared).`);
      }

      if (res.status === 404 && method !== 'initialize' && hadSession && allowRetry) {
        await res.body?.cancel().catch(() => {});
        sess.mcpSessionId = null;
        sess.initialized = false;
        await ensureLiveSession(server, { skipQueue: true });
        return liveJsonRpcCall(server, method, params, {
          allowRetry: false,
          allowAuthRefresh,
          skipQueue: true,
        });
      }

      if (!res.ok) {
        throw new Error(`MCP ${server} HTTP ${res.status}: ${sanitizeText(await res.text())}`);
      }

      const sid = res.headers.get('mcp-session-id');
      if (sid) sess.mcpSessionId = sid;

      const parsed = await parseStreamableResponse(res, requestId);
      if (parsed === null) {
        throw new Error(`MCP ${server} response did not contain a matching JSON-RPC message.`);
      }
      if (parsed?.error) {
        const isAuthRpcErr =
          parsed.error?.code === -32001 || String(parsed.error?.code) === '-32001';
        if (isAuthRpcErr) {
          if (allowAuthRefresh && sess.refreshToken) {
            const refreshed = await refreshAccessToken(server);
            if (refreshed) {
              if (method !== 'initialize') {
                await ensureLiveSession(server, { skipQueue: true });
              }
              return liveJsonRpcCall(server, method, params, {
                allowRetry,
                allowAuthRefresh: false,
                skipQueue: true,
              });
            }
          }
          clearAuthSession(server, { markExpired: true });
          throw new Error(
            `MCP ${server} JSON-RPC -32001: ${sanitizeText(parsed.error.message || 'Unauthorized')} (session cleared).`,
          );
        }
        throw new Error(sanitizeText(parsed.error.message || JSON.stringify(parsed.error)));
      }
      return parsed?.result ?? parsed;
    }
  };
  return skipQueue ? execute() : enqueueLiveRequest(execute);
}

async function ensureLiveSession(server, { skipQueue = false } = {}) {
  assertServer(server);
  if (sessions[server].initialized) return;
  await liveJsonRpcCall(
    server,
    'initialize',
    {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'swiggy-campus-concierge', version: '1.0.0' },
    },
    { allowRetry: false, skipQueue },
  );
  await sendInitializedNotification(server);
  sessions[server].initialized = true;
}

// Simulated handlers follow real Swiggy MCP tool names so trace logs match live wire schemas.
function simulateTool(server, tool, args = {}) {
  assertServer(server);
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
        const r = FOOD_RESTAURANTS.find((x) => x.restaurantId === args.restaurantId);
        if (!r) {
          throw httpError(`Unknown restaurantId: ${String(args.restaurantId ?? '')}`, 404);
        }
        return {
          restaurantId: r.restaurantId,
          name: r.name,
          categories: [{ title: 'Bulk Event Meal Boxes', items: [r.vegBox, r.nonVegBox] }],
        };
      }
      case 'update_food_cart':
        return {
          status: 'STAGED',
          restaurantId: args.restaurantId || args.restaurants?.[0]?.restaurantId,
          restaurantSplitCount: args.restaurants?.length || 1,
          totalBoxes:
            args.totalBoxes ||
            (Array.isArray(args.cartItems)
              ? args.cartItems.reduce((s, i) => s + Number(i.quantity || 0), 0)
              : undefined),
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
        return { status: 'SIMULATED_CONFIRMED', orderIds, scheduledSlot: args.scheduledSlot };
      }
      default:
        return { ok: true, tool, args };
    }
  }

  // Instamart MCP
  switch (tool) {
    case 'get_addresses':
      return { addresses: CAMPUS_ADDRESSES };
    case 'search_products': {
      const rawQuery = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
      const tokens = rawQuery
        ? rawQuery
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((t) => t.length >= 2)
        : [];
      const matched = tokens.length
        ? INSTAMART_SKUS.filter((s) => {
            const haystack = `${s.name} ${s.category}`.toLowerCase();
            return haystack.includes(rawQuery) || tokens.some((t) => haystack.includes(t));
          })
        : INSTAMART_SKUS;
      return {
        addressId: args.addressId,
        storeId: INSTAMART_DARK_STORE.storeId,
        query: args.query || 'water bottles juice snacks plates cups cutlery',
        products: matched.map((s) => ({
          spinId: s.spinId,
          skuId: s.skuId,
          name: s.name,
          category: s.category,
          price: s.price,
          packSize: s.packSize,
          stock: s.stock,
          inStock: s.stock > 0,
          gstRate: s.gstRate,
          hsn: s.hsn,
          allergens: s.allergens,
        })),
      };
    }
    case 'update_cart':
      return {
        status: 'STAGED',
        storeId: INSTAMART_DARK_STORE.storeId,
        skuCount: args.items?.length || 0,
        billTotal: args.billTotal,
        scheduledSlot: args.scheduledSlot,
      };
    case 'checkout':
      return {
        status: 'SIMULATED_CONFIRMED',
        orderId: `SWG-IM-${Date.now().toString().slice(-6)}`,
        scheduledSlot: args.scheduledSlot,
      };
    default:
      return { ok: true, tool, args };
  }
}

export async function callMcpTool(server, tool, args = {}, trace = []) {
  assertServer(server);
  const started = Date.now();
  const isLive = Boolean(sessions[server].accessToken);
  const endpoint = MCP_ENDPOINTS[server];
  const safeArgs = isPlainObject(args) ? args : {};
  let liveArgs = safeArgs;
  if (server === 'food' && tool === 'search_restaurants' && Object.hasOwn(safeArgs, 'tier')) {
    const { tier: _tier, ...withoutTier } = safeArgs;
    liveArgs = withoutTier;
  }

  let mode = isLive ? 'live' : 'simulated';
  let result;
  let error = null;

  if (isLive) {
    try {
      await ensureLiveSession(server);
      const rawResult = await liveJsonRpcCall(server, 'tools/call', {
        name: tool,
        arguments: liveArgs,
      });
      if (rawResult?.isError === true) {
        const msg = extractMcpText(rawResult) || `MCP tool ${tool} returned isError=true.`;
        throw new Error(sanitizeText(msg));
      }
      if (tool === 'place_food_order' || tool === 'checkout') {
        const extracted = extractLiveOrderIds(server, rawResult);
        result = {
          ...(isPlainObject(rawResult) ? rawResult : { raw: rawResult }),
          ...(server === 'food' ? { orderIds: extracted.orderIds } : { orderId: extracted.orderId }),
          mode: 'live',
          ...(extracted.warning ? { orderIdWarning: extracted.warning } : {}),
        };
      } else {
        result = rawResult;
      }
    } catch (err) {
      // Surface live failure transparently and degrade to simulation for the demo.
      error = sanitizeText(err?.message || 'Live MCP call failed.');
      mode = 'simulated-fallback';
      const simResult = simulateTool(server, tool, safeArgs);
      result =
        tool === 'place_food_order' || tool === 'checkout'
          ? {
              ...simResult,
              ...(server === 'food' ? { orderIds: null } : { orderId: null }),
              mode: 'simulated-fallback',
              status: 'SIMULATED_FALLBACK',
              fallbackError: error,
            }
          : simResult;
    }
  } else {
    result = simulateTool(server, tool, safeArgs);
  }

  trace.push({
    id: crypto.randomUUID(),
    server,
    endpoint: endpoint.replace('https://', ''),
    mode,
    method: 'tools/call',
    tool,
    request: {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { name: tool, arguments: isLive ? liveArgs : safeArgs },
    },
    response: error ? { fallbackError: error, result } : result,
    durationMs: Math.max(8, Date.now() - started),
    timestamp: new Date().toISOString(),
  });

  return result;
}
