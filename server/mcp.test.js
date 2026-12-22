import test, { after, afterEach, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const SAVED_ENV = {
  SWIGGY_FOOD_ACCESS_TOKEN: process.env.SWIGGY_FOOD_ACCESS_TOKEN,
  SWIGGY_IM_ACCESS_TOKEN: process.env.SWIGGY_IM_ACCESS_TOKEN,
};
const REAL_FETCH = globalThis.fetch;
const REAL_DATE_NOW = Date.now;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let mcp;

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function discoveryBody(overrides = {}) {
  return {
    issuer: 'https://mcp.swiggy.com',
    registration_endpoint: 'https://mcp.swiggy.com/auth/register',
    authorization_endpoint: 'https://mcp.swiggy.com/auth/authorize',
    token_endpoint: 'https://mcp.swiggy.com/auth/token',
    ...overrides,
  };
}

async function connectServerViaStubOAuth(server, redirectUri = `http://127.0.0.1:3001/api/oauth/${server}/callback`) {
  let lastTokenBody = null;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-authorization-server')) {
      return jsonResponse(discoveryBody());
    }
    if (u === 'https://mcp.swiggy.com/auth/register') {
      return jsonResponse({ client_id: `client-${server}-1` });
    }
    if (u === 'https://mcp.swiggy.com/auth/token') {
      lastTokenBody = new URLSearchParams(init.body.toString());
      return jsonResponse({ access_token: `tok-${server}-live` });
    }
    throw new Error(`Unexpected fetch during OAuth setup: ${u}`);
  };
  const { authUrl, state } = await mcp.startOAuthFlow(server, redirectUri);
  await mcp.completeOAuthFlow(server, 'auth-code-123', state, state);
  return { authUrl, state, lastTokenBody };
}

before(async () => {
  delete process.env.SWIGGY_FOOD_ACCESS_TOKEN;
  delete process.env.SWIGGY_IM_ACCESS_TOKEN;
  mcp = await import('./mcp.js');
});

afterEach(() => {
  globalThis.fetch = REAL_FETCH;
  Date.now = REAL_DATE_NOW;
  if (mcp) {
    mcp.disconnectMcp('food');
    mcp.disconnectMcp('im');
  }
});

after(() => {
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

test('assertServer rejects prototype keys and unknown names with status 400', async () => {
  for (const bad of ['__proto__', 'constructor', 'toString', 'invalid', null, 123]) {
    assert.throws(
      () => mcp.assertServer(bad),
      (err) => err.status === 400,
      `assertServer(${String(bad)})`,
    );
  }
  await assert.rejects(() => mcp.callMcpTool('__proto__', 'get_addresses'), (err) => err.status === 400);
  assert.throws(() => mcp.disconnectMcp('constructor'), (err) => err.status === 400);
  assert.equal(Object.getPrototypeOf({}), Object.prototype);
});

test('simulated get_restaurant_menu throws 404 on unknown ID and search_products filters with metadata', async () => {
  await assert.rejects(
    () => mcp.callMcpTool('food', 'get_restaurant_menu', { restaurantId: 'missing_rest' }),
    (err) => err.status === 404,
  );

  const trace = [];
  const res = await mcp.callMcpTool('im', 'search_products', { query: 'water' }, trace);
  assert.equal(res.products.length, 1);
  const p = res.products[0];
  assert.equal(p.skuId, 'sku_bisleri_250_48');
  assert.equal(typeof p.stock, 'number');
  assert.equal(typeof p.gstRate, 'number');
  assert.equal(typeof p.hsn, 'string');
  assert.ok(Array.isArray(p.allergens));

  const all = await mcp.callMcpTool('im', 'search_products', {}, trace);
  assert.equal(all.products.length, 6);

  // Trace IDs are unique UUIDs
  assert.equal(trace.length, 2);
  for (const entry of trace) {
    assert.match(entry.id, UUID_RE);
  }
  assert.equal(new Set(trace.map((e) => e.id)).size, trace.length);
});

test('OAuth 2.1 + PKCE S256, state validation, missing code, cross-server, replay, and TTL expiry', async () => {
  let tokenCalls = 0;
  let capturedTokenParams = null;

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-authorization-server')) {
      return jsonResponse(discoveryBody());
    }
    if (u === 'https://mcp.swiggy.com/auth/register') {
      return jsonResponse({ client_id: 'cid-food-pkce' });
    }
    if (u === 'https://mcp.swiggy.com/auth/token') {
      tokenCalls += 1;
      capturedTokenParams = new URLSearchParams(init.body.toString());
      return jsonResponse({ access_token: 'live-food-token' });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const { authUrl, state } = await mcp.startOAuthFlow(
    'food',
    'http://127.0.0.1:3001/api/oauth/food/callback',
  );
  const parsed = new URL(authUrl);
  assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
  const challenge = parsed.searchParams.get('code_challenge');
  assert.ok(challenge && challenge.length === 43);

  // missing expectedState cookie (undefined, null, empty) must NOT pass or consume valid state
  for (const missingCookie of [undefined, null, '']) {
    await assert.rejects(
      () => mcp.completeOAuthFlow('food', 'code1', state, missingCookie),
      (err) => err.status === 400,
    );
  }
  // expectedState mismatch does NOT consume valid state
  await assert.rejects(
    () => mcp.completeOAuthFlow('food', 'code1', state, 'wrong-state'),
    (err) => err.status === 400,
  );
  // missing code does NOT consume valid state
  await assert.rejects(
    () => mcp.completeOAuthFlow('food', '', state, state),
    (err) => err.status === 400,
  );
  // cross-server state rejected without consuming valid food state
  await assert.rejects(
    () => mcp.completeOAuthFlow('im', 'code1', state, state),
    (err) => err.status === 400,
  );
  assert.equal(tokenCalls, 0);

  // Valid completion succeeds and verifies S256 challenge matches code_verifier
  await mcp.completeOAuthFlow('food', 'code1', state, state);
  assert.equal(tokenCalls, 1);
  const verifier = capturedTokenParams.get('code_verifier');
  assert.equal(base64Url(crypto.createHash('sha256').update(verifier).digest()), challenge);
  assert.equal(mcp.getMcpStatus().food.mode, 'live');

  // Replayed state rejected
  await assert.rejects(
    () => mcp.completeOAuthFlow('food', 'code1', state, state),
    (err) => err.status === 400,
  );

  // TTL expiry rejected
  const nowBase = 1_700_000_000_000;
  Date.now = () => nowBase;
  const expiring = await mcp.startOAuthFlow(
    'food',
    'http://127.0.0.1:3001/api/oauth/food/callback',
  );
  Date.now = () => nowBase + 10 * 60 * 1000 + 1;
  await assert.rejects(
    () => mcp.completeOAuthFlow('food', 'code2', expiring.state, expiring.state),
    (err) => err.status === 400,
  );
});

test('DCR coalesces concurrent /start calls and re-registers when redirectUri changes', async () => {
  let discoveryCalls = 0;
  let dcrCalls = 0;
  let releaseDcr;
  let markDcrEntered;
  const dcrGate = new Promise((resolve) => {
    releaseDcr = resolve;
  });
  const dcrEntered = new Promise((resolve) => {
    markDcrEntered = resolve;
  });

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-authorization-server')) {
      discoveryCalls += 1;
      return jsonResponse(discoveryBody());
    }
    if (u === 'https://mcp.swiggy.com/auth/register') {
      dcrCalls += 1;
      const body = JSON.parse(init.body);
      if (dcrCalls === 1) {
        markDcrEntered();
        await dcrGate;
      }
      return jsonResponse({ client_id: `cid-im-${dcrCalls}`, redirect: body.redirect_uris[0] });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const r1 = 'http://127.0.0.1:3001/api/oauth/im/callback';
  const r2 = 'http://127.0.0.1:5173/api/oauth/im/callback';
  const p1 = mcp.startOAuthFlow('im', r1);
  const p2 = mcp.startOAuthFlow('im', r1);
  await dcrEntered;
  while (discoveryCalls < 2) {
    await Promise.resolve();
  }
  await Promise.resolve();
  releaseDcr();
  const [f1, f2] = await Promise.all([p1, p2]);
  assert.equal(dcrCalls, 1);
  assert.equal(new URL(f1.authUrl).searchParams.get('client_id'), 'cid-im-1');
  assert.equal(new URL(f2.authUrl).searchParams.get('client_id'), 'cid-im-1');
  assert.notEqual(f1.state, f2.state);

  const f3 = await mcp.startOAuthFlow('im', r2);
  assert.equal(dcrCalls, 2);
  assert.equal(new URL(f3.authUrl).searchParams.get('client_id'), 'cid-im-2');
});

test('discovery rejects untrusted origins/http/issuer mismatch and unvalidated client_id/access_token', async () => {
  for (const badMeta of [
    discoveryBody({ authorization_endpoint: 'http://mcp.swiggy.com/auth/authorize' }),
    discoveryBody({ token_endpoint: 'https://evil.example/auth/token' }),
    discoveryBody({ issuer: 'https://evil.example' }),
  ]) {
    globalThis.fetch = async () => jsonResponse(badMeta);
    await assert.rejects(() =>
      mcp.startOAuthFlow('food', 'http://127.0.0.1:3001/api/oauth/food/callback'),
    );
  }

  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/.well-known/oauth-authorization-server')) {
      return jsonResponse(discoveryBody());
    }
    return jsonResponse({ client_id: '   ' });
  };
  await assert.rejects(
    () => mcp.startOAuthFlow('food', 'http://127.0.0.1:3009/api/oauth/food/callback'),
    /client_id/i,
  );

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-authorization-server')) return jsonResponse(discoveryBody());
    if (u.endsWith('/auth/register')) return jsonResponse({ client_id: 'cid-ok' });
    return jsonResponse({ access_token: '' });
  };
  const { state } = await mcp.startOAuthFlow(
    'food',
    'http://127.0.0.1:3009/api/oauth/food/callback',
  );
  await assert.rejects(
    () => mcp.completeOAuthFlow('food', 'code-ok', state, state),
    /access_token/i,
  );
});

test('live MCP session lifecycle, 404 retry, multi-line SSE, tier stripping, isError, missing order IDs, fallback, 401, and disconnect', async () => {
  await connectServerViaStubOAuth('food');

  // 1) initialize 500 with mcp-session-id must NOT persist bad session ID
  const seenSessionHeaders = [];
  globalThis.fetch = async (_url, init = {}) => {
    seenSessionHeaders.push(init.headers?.['Mcp-Session-Id'] || null);
    return new Response('init boom', {
      status: 500,
      headers: { 'mcp-session-id': 'bad-sess' },
    });
  };
  const initFailTrace = [];
  await mcp.callMcpTool('food', 'get_addresses', {}, initFailTrace);
  assert.equal(initFailTrace[0].mode, 'simulated-fallback');
  assert.equal(seenSessionHeaders[0], null);

  // 2) Normal initialize -> notifications/initialized (sent once) -> multi-line SSE -> tier stripped -> 404 retry
  let initCount = 0;
  let notifiedCount = 0;
  let searchCallCount = 0;
  let capturedSearchArgs = null;
  let send404Once = true;

  globalThis.fetch = async (_url, init = {}) => {
    const method = init.method || 'POST';
    if (method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    const body = JSON.parse(init.body);
    if (body.method === 'initialize') {
      initCount += 1;
      assert.notEqual(init.headers?.['Mcp-Session-Id'], 'bad-sess');
      return jsonResponse(
        { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-03-26' } },
        { headers: { 'mcp-session-id': `sess-${initCount}` } },
      );
    }
    if (body.method === 'notifications/initialized') {
      notifiedCount += 1;
      assert.equal('id' in body, false);
      return new Response(null, { status: 202 });
    }
    if (body.method === 'tools/call' && body.params.name === 'search_restaurants') {
      searchCallCount += 1;
      capturedSearchArgs = body.params.arguments;
      if (send404Once) {
        send404Once = false;
        return new Response('session expired', { status: 404 });
      }
      const matchJson = JSON.stringify(
        {
          jsonrpc: '2.0',
          id: body.id,
          result: { restaurants: [{ restaurantId: 'live_r1' }] },
        },
        null,
        2,
      );
      const ssePayload = [
        'data: {"jsonrpc":"2.0","method":"notifications/progress","params":{"progress":1}}',
        '',
        'data: {"jsonrpc":"2.0","id":"wrong-id","result":{"bad":true}}',
        '',
        'data: [DONE]',
        '',
        ...matchJson.split('\n').map((line) => `data: ${line}`),
        '',
      ].join('\n');
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(ssePayload));
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'TEXT/EVENT-STREAM; charset=utf-8' },
      });
    }
    if (body.method === 'tools/call' && body.params.name === 'get_restaurant_menu') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: { isError: true, content: [{ type: 'text', text: 'Menu unavailable' }] },
      });
    }
    if (body.method === 'tools/call' && body.params.name === 'place_food_order') {
      if (body.params.arguments.failNow) {
        return new Response('X'.repeat(400), { status: 500 });
      }
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: { content: [{ type: 'text', text: 'Accepted without explicit ID' }] },
      });
    }
    throw new Error(`Unexpected RPC: ${body.method}`);
  };

  const searchTrace = [];
  const searchRes = await mcp.callMcpTool(
    'food',
    'search_restaurants',
    { addressId: 'live_addr', query: 'biryani', tier: 'standard' },
    searchTrace,
  );
  assert.equal(initCount, 2);
  assert.equal(notifiedCount, 2);
  assert.equal(searchCallCount, 2);
  assert.equal('tier' in capturedSearchArgs, false);
  assert.equal('tier' in searchTrace[0].request.params.arguments, false);
  assert.deepEqual(searchRes, { restaurants: [{ restaurantId: 'live_r1' }] });
  assert.equal(searchTrace[0].mode, 'live');

  // isError === true degrades to simulated-fallback
  const errTrace = [];
  await mcp.callMcpTool('food', 'get_restaurant_menu', { restaurantId: 'rest_campus_tiffin_01' }, errTrace);
  assert.equal(errTrace[0].mode, 'simulated-fallback');
  assert.match(errTrace[0].response.fallbackError, /Menu unavailable/);

  // place_food_order omitting order IDs returns orderIds: null + orderIdWarning (no fake SWG-FD-*)
  const noIdRes = await mcp.callMcpTool('food', 'place_food_order', {
    addressId: 'live_addr',
    restaurants: [{ restaurantId: 'live_r1', boxCount: 10, total: 1000 }],
  });
  assert.equal(noIdRes.mode, 'live');
  assert.equal(noIdRes.orderIds, null);
  assert.match(noIdRes.orderIdWarning, /did not include an order ID/i);

  // Live failure on place_food_order returns SIMULATED_FALLBACK with truncated fallbackError (<= 200 chars)
  const failOrder = await mcp.callMcpTool('food', 'place_food_order', {
    failNow: true,
    restaurants: [{ restaurantId: 'rest_campus_tiffin_01', boxCount: 10, total: 1000 }],
  });
  assert.equal(failOrder.mode, 'simulated-fallback');
  assert.equal(failOrder.status, 'SIMULATED_FALLBACK');
  assert.ok(failOrder.fallbackError.length <= 200);

  // HTTP 401 clears token, marks expired: true, and reverts getMcpStatus().food.mode to 'simulated'
  globalThis.fetch = async () => new Response('unauthorized', { status: 401 });
  const unauthTrace = [];
  await mcp.callMcpTool('food', 'get_addresses', {}, unauthTrace);
  assert.equal(unauthTrace[0].mode, 'simulated-fallback');
  assert.equal(mcp.getMcpStatus().food.mode, 'simulated');
  assert.equal(mcp.getMcpStatus().food.connected, false);
  assert.equal(mcp.getMcpStatus().food.expired, true);
});

test('disconnectMcp clears pendingPkce, sets expired=false, and sends best-effort DELETE + /auth/logout', async () => {
  await connectServerViaStubOAuth('im');

  const deleteHeaders = [];
  const logoutCalls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-authorization-server')) return jsonResponse(discoveryBody());
    if (u.endsWith('/auth/register')) return jsonResponse({ client_id: 'cid-im-del' });
    if (init.method === 'DELETE') {
      deleteHeaders.push(init.headers);
      return new Response(null, { status: 204 });
    }
    if (u === 'https://mcp.swiggy.com/auth/logout') {
      logoutCalls.push({ headers: init.headers, body: init.body });
      return new Response(null, { status: 204 });
    }
    const body = JSON.parse(init.body);
    if (body.method === 'initialize') {
      return jsonResponse(
        { jsonrpc: '2.0', id: body.id, result: {} },
        { headers: { 'mcp-session-id': 'im-sess-99' } },
      );
    }
    if (body.method === 'notifications/initialized') {
      return new Response(null, { status: 202 });
    }
    return jsonResponse({ jsonrpc: '2.0', id: body.id, result: { addresses: [] } });
  };

  await mcp.callMcpTool('im', 'get_addresses', {});
  const pending = await mcp.startOAuthFlow('im', 'http://127.0.0.1:3001/api/oauth/im/callback');

  mcp.disconnectMcp('im');
  const st = mcp.getMcpStatus().im;
  assert.equal(st.mode, 'simulated');
  assert.equal(st.expired, false);
  assert.equal(st.expiresAt, null);
  assert.equal(deleteHeaders.length, 1);
  assert.equal(deleteHeaders[0]['Mcp-Session-Id'], 'im-sess-99');
  assert.equal(deleteHeaders[0].Authorization, 'Bearer tok-im-live');
  assert.equal(logoutCalls.length, 1);
  assert.equal(logoutCalls[0].headers.Authorization, 'Bearer tok-im-live');

  await assert.rejects(
    () => mcp.completeOAuthFlow('im', 'code', pending.state, pending.state),
    (err) => err.status === 400,
  );
});

function makeFakeJwt(payload) {
  const hdr = base64Url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = base64Url(Buffer.from(JSON.stringify(payload)));
  return `${hdr}.${body}.sig`;
}

test('OAuth token expiry tracking: JWT exp, expires_in, automatic expiry on getMcpStatus/isServerLive, and no secret leaks', async () => {
  const nowBase = 1_800_000_000_000;
  Date.now = () => nowBase;

  const jwtExpSec = Math.floor(nowBase / 1000) + 120;
  const jwt = makeFakeJwt({ sub: 'u1', exp: jwtExpSec });
  assert.equal(mcp.decodeJwtExpiryMs(jwt), jwtExpSec * 1000);
  assert.equal(mcp.decodeJwtExpiryMs('not-a-jwt'), null);

  // 1) JWT exp takes precedence
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-authorization-server')) return jsonResponse(discoveryBody());
    if (u.endsWith('/auth/register')) return jsonResponse({ client_id: 'cid-exp-1' });
    if (u.endsWith('/auth/token')) return jsonResponse({ access_token: jwt, expires_in: 9999 });
    throw new Error(`Unexpected URL: ${u}`);
  };
  const f1 = await mcp.startOAuthFlow('food', 'http://127.0.0.1:3001/api/oauth/food/callback');
  await mcp.completeOAuthFlow('food', 'c1', f1.state, f1.state);

  const st1 = mcp.getMcpStatus().food;
  assert.equal(st1.mode, 'live');
  assert.equal(st1.expiresAt, new Date(jwtExpSec * 1000).toISOString());
  assert.equal(st1.expiresInSeconds, 120);
  assert.equal(st1.expired, false);
  assert.equal(st1.canRefresh, false);
  assert.equal('accessToken' in st1, false);
  assert.equal('refreshToken' in st1, false);
  assert.equal('tokenEndpoint' in st1, false);
  assert.equal('clientId' in st1, false);

  // Advance past expiry without refresh_token -> auto-expires
  Date.now = () => jwtExpSec * 1000 + 1000;
  assert.equal(mcp.isServerLive('food'), false);
  const stExpired = mcp.getMcpStatus().food;
  assert.equal(stExpired.mode, 'simulated');
  assert.equal(stExpired.connected, false);
  assert.equal(stExpired.expired, true);
  assert.equal(stExpired.expiresAt, null);

  // 2) Fallback to expires_in when token is opaque (non-JWT)
  Date.now = () => nowBase;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-authorization-server')) return jsonResponse(discoveryBody());
    if (u.endsWith('/auth/register')) return jsonResponse({ client_id: 'cid-exp-2' });
    if (u.endsWith('/auth/token')) return jsonResponse({ access_token: 'opaque-tok', expires_in: 600 });
    throw new Error(`Unexpected URL: ${u}`);
  };
  const f2 = await mcp.startOAuthFlow('im', 'http://127.0.0.1:3001/api/oauth/im/callback');
  await mcp.completeOAuthFlow('im', 'c2', f2.state, f2.state);

  const st2 = mcp.getMcpStatus().im;
  assert.equal(st2.mode, 'live');
  assert.equal(st2.expiresAt, new Date(nowBase + 600_000).toISOString());
  assert.equal(st2.expiresInSeconds, 600);
});

test('OAuth refresh_token rotation on HTTP 401, JSON-RPC -32001, proactive expiry, single-flight coalescing, and expiry fallback on failed refresh', async () => {
  const nowBase = 1_800_000_000_000;
  Date.now = () => nowBase;

  let dcrBody = null;
  let refreshCalls = 0;
  let refreshTokensSeen = [];
  let tokenNum = 0;
  let forceAuthMode = '401'; // '401' | '-32001' | 'ok'
  let failRefresh = false;

  const makeTokenPair = (ttlSec) => {
    tokenNum += 1;
    return {
      access_token: makeFakeJwt({ n: tokenNum, exp: Math.floor(Date.now() / 1000) + ttlSec }),
      refresh_token: `rt-${tokenNum}`,
    };
  };

  let releaseRefresh = null;
  let refreshGate = null;

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-authorization-server')) return jsonResponse(discoveryBody());
    if (u.endsWith('/auth/register')) {
      dcrBody = JSON.parse(init.body);
      return jsonResponse({ client_id: 'cid-ref' });
    }
    if (u.endsWith('/auth/token')) {
      const params = new URLSearchParams(init.body.toString());
      if (params.get('grant_type') === 'authorization_code') {
        return jsonResponse(makeTokenPair(300));
      }
      if (params.get('grant_type') === 'refresh_token') {
        refreshCalls += 1;
        refreshTokensSeen.push(params.get('refresh_token'));
        if (refreshGate) await refreshGate;
        if (failRefresh) {
          return jsonResponse({ error: 'invalid_grant' }, { status: 400 });
        }
        return jsonResponse(makeTokenPair(300));
      }
    }
    if (init.method === 'DELETE' || u.endsWith('/auth/logout')) {
      return new Response(null, { status: 204 });
    }
    const body = JSON.parse(init.body);
    if (body.method === 'initialize') {
      return jsonResponse(
        { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-03-26' } },
        { headers: { 'mcp-session-id': `sess-${tokenNum}` } },
      );
    }
    if (body.method === 'notifications/initialized') {
      return new Response(null, { status: 202 });
    }
    if (forceAuthMode === '401') {
      forceAuthMode = 'ok';
      return new Response('expired', { status: 401 });
    }
    if (forceAuthMode === '-32001') {
      forceAuthMode = 'ok';
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        error: { code: -32001, message: 'Token expired' },
      });
    }
    return jsonResponse({
      jsonrpc: '2.0',
      id: body.id,
      result: { addresses: [{ id: 'live_after_refresh', addressLine: 'Campus' }] },
    });
  };

  // Connect & verify DCR requested refresh_token grant (unique redirectUri forces fresh DCR)
  const started = await mcp.startOAuthFlow('food', 'http://127.0.0.1:3099/api/oauth/food/callback');
  assert.deepEqual(dcrBody.grant_types, ['authorization_code', 'refresh_token']);
  await mcp.completeOAuthFlow('food', 'code-ref', started.state, started.state);
  assert.equal(mcp.getMcpStatus().food.canRefresh, true);

  // 1) HTTP 401 triggers refresh_token rotation + retry
  const t1 = [];
  const r1 = await mcp.callMcpTool('food', 'get_addresses', {}, t1);
  assert.equal(refreshCalls, 1);
  assert.equal(refreshTokensSeen[0], 'rt-1');
  assert.equal(t1[0].mode, 'live');
  assert.equal(r1.addresses[0].id, 'live_after_refresh');

  // 2) JSON-RPC -32001 triggers refresh_token rotation + retry
  forceAuthMode = '-32001';
  const t2 = [];
  const r2 = await mcp.callMcpTool('food', 'get_addresses', {}, t2);
  assert.equal(refreshCalls, 2);
  assert.equal(refreshTokensSeen[1], 'rt-2');
  assert.equal(t2[0].mode, 'live');
  assert.equal(r2.addresses[0].id, 'live_after_refresh');

  // 3) Proactive refresh triggers when within 10s of expiry
  Date.now = () => nowBase + 295_000;
  const t3 = [];
  const r3 = await mcp.callMcpTool('food', 'get_addresses', {}, t3);
  assert.equal(refreshCalls, 3);
  assert.equal(refreshTokensSeen[2], 'rt-3');
  assert.equal(t3[0].mode, 'live');
  assert.equal(r3.addresses[0].id, 'live_after_refresh');

  // 4) Single-flight coalescing across concurrent refreshAccessToken calls
  refreshGate = new Promise((resolve) => {
    releaseRefresh = resolve;
  });
  const pA = mcp.refreshAccessToken('food');
  const pB = mcp.refreshAccessToken('food');
  await new Promise((resolve) => setTimeout(resolve, 10));
  releaseRefresh();
  const [okA, okB] = await Promise.all([pA, pB]);
  refreshGate = null;
  assert.equal(okA, true);
  assert.equal(okB, true);
  assert.equal(refreshCalls, 4);

  // 5) Failed refresh clears session, marks expired: true, and degrades call cleanly
  failRefresh = true;
  forceAuthMode = '401';
  const tFail = [];
  await mcp.callMcpTool('food', 'get_addresses', {}, tFail);
  assert.equal(refreshCalls, 5);
  assert.equal(tFail[0].mode, 'simulated-fallback');
  const stFail = mcp.getMcpStatus().food;
  assert.equal(stFail.mode, 'simulated');
  assert.equal(stFail.connected, false);
  assert.equal(stFail.expired, true);
  assert.equal(stFail.canRefresh, false);
});

test('extractAddresses normalizes nested MCP text JSON payloads', () => {
  const addresses = mcp.extractAddresses({
    content: [
      {
        type: 'text',
        text: JSON.stringify({ addresses: [{ address_id: 'live_addr_42', label: 'Gate 2' }] }),
      },
    ],
  });
  assert.deepEqual(addresses, [{ address_id: 'live_addr_42', label: 'Gate 2', addressId: 'live_addr_42' }]);
});
