import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DEFAULT_PRESET } from './planner.js';

const SAVED_ENV = {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  SWIGGY_FOOD_ACCESS_TOKEN: process.env.SWIGGY_FOOD_ACCESS_TOKEN,
  SWIGGY_IM_ACCESS_TOKEN: process.env.SWIGGY_IM_ACCESS_TOKEN,
  APP_BASE_URL: process.env.APP_BASE_URL,
  OAUTH_REDIRECT_BASE_URL: process.env.OAUTH_REDIRECT_BASE_URL,
};

let server;
let baseUrl;

function restoreEnv() {
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

before(async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.SWIGGY_FOOD_ACCESS_TOKEN;
  delete process.env.SWIGGY_IM_ACCESS_TOKEN;
  delete process.env.APP_BASE_URL;
  delete process.env.OAUTH_REDIRECT_BASE_URL;

  const { app } = await import('./index.js');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  restoreEnv();
});

test('GET /api/health returns safe metadata and security headers without x-powered-by', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.match(res.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);

  const json = await res.json();
  assert.equal(json.ok, true);
  assert.deepEqual(Object.keys(json.gemini).sort(), ['configured', 'model']);
  assert.equal(json.mcp.food.mode, 'simulated');
  assert.equal(json.mcp.im.mode, 'simulated');
  assert.equal('accessToken' in json.mcp.food, false);
  assert.equal('refreshToken' in json.mcp.food, false);
  assert.equal('tokenEndpoint' in json.mcp.food, false);
  assert.equal('clientId' in json.mcp.food, false);
  assert.equal(json.mcp.food.expiresAt, null);
  assert.equal(json.mcp.food.expiresInSeconds, null);
  assert.equal(json.mcp.food.expired, false);
  assert.equal(json.mcp.food.canRefresh, false);
  assert.ok(Array.isArray(json.addresses) && json.addresses.length === 4);
});

test('GET /api/preset returns presets and campus addresses', async () => {
  const res = await fetch(`${baseUrl}/api/preset`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.preset.headcount, 150);
  assert.equal(json.presets.length, 3);
  assert.equal(json.addresses.length, 4);
});

test('POST /api/plan returns 200 with serverModes and rejects invalid/malformed JSON cleanly', async () => {
  const ok = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(DEFAULT_PRESET),
  });
  assert.equal(ok.status, 200);
  const okJson = await ok.json();
  assert.deepEqual(okJson.serverModes, { food: 'simulated', im: 'simulated' });
  assert.equal(okJson.plan.grandTotal, 28475);
  assert.equal(okJson.invoicePack.packMode, 'simulated');

  const badInput = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ headcount: 10 }),
  });
  assert.equal(badInput.status, 400);
  assert.match(badInput.headers.get('content-type') || '', /application\/json/);

  const arrBody = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([]),
  });
  assert.equal(arrBody.status, 400);
  assert.match((await arrBody.json()).error, /JSON object/i);

  const primitiveBody = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '"not-an-object"',
  });
  assert.equal(primitiveBody.status, 400);
  assert.match(primitiveBody.headers.get('content-type') || '', /application\/json/);

  const malformed = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad',
  });
  assert.equal(malformed.status, 400);
  assert.match(malformed.headers.get('content-type') || '', /application\/json/);
  const malformedText = await malformed.text();
  assert.doesNotMatch(malformedText, /<html|<pre>|node_modules|\/Users\//i);
  assert.deepEqual(JSON.parse(malformedText), { error: 'Invalid JSON payload.' });
});

test('unknown /api/* routes return JSON 404 (never HTML)', async () => {
  for (const path of ['/api/nope', '/api/oauth/status']) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.equal(res.status, 404, path);
    assert.match(res.headers.get('content-type') || '', /application\/json/);
    assert.deepEqual(await res.json(), { error: 'API route not found.' });
  }
});

test('cross-origin and cross-site mutations are rejected with 403', async () => {
  const evilOrigin = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify(DEFAULT_PRESET),
  });
  assert.equal(evilOrigin.status, 403);

  const crossSite = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
    body: JSON.stringify(DEFAULT_PRESET),
  });
  assert.equal(crossSite.status, 403);

  const crossApprove = await fetch(`${baseUrl}/api/cart/food/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ humanConfirmed: true }),
  });
  assert.equal(crossApprove.status, 403);
});

test('cart approval enforces strict booleans, over-budget confirmation, idempotency, and invoice updates', async () => {
  // Stage fresh within-budget plan
  const planRes = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(DEFAULT_PRESET),
  });
  assert.equal(planRes.status, 200);

  for (const body of [{}, { humanConfirmed: false }, { humanConfirmed: 'false' }, { humanConfirmed: 1 }, []]) {
    const res = await fetch(`${baseUrl}/api/cart/im/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 400, `IM approve should reject ${JSON.stringify(body)}`);
  }

  // Approve IM cart
  const imOk = await fetch(`${baseUrl}/api/cart/im/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ humanConfirmed: true }),
  });
  assert.equal(imOk.status, 200);
  const imJson = await imOk.json();
  assert.equal(imJson.approval.status, 'SIMULATED_CONFIRMED');
  assert.equal(imJson.approval.approved, true);
  assert.equal(imJson.invoicePack.imInvoice.approved, true);
  assert.equal(imJson.invoicePack.foodInvoices[0].approved, false);

  // Duplicate IM approval rejected with 409
  const imDup = await fetch(`${baseUrl}/api/cart/im/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ humanConfirmed: true }),
  });
  assert.equal(imDup.status, 409);

  // Approve Food cart
  const foodOk = await fetch(`${baseUrl}/api/cart/food/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ humanConfirmed: true }),
  });
  assert.equal(foodOk.status, 200);
  const foodJson = await foodOk.json();
  assert.equal(foodJson.approval.status, 'SIMULATED_CONFIRMED');
  assert.equal(foodJson.invoicePack.foodInvoices.every((i) => i.approved), true);
  assert.equal(foodJson.invoicePack.imInvoice.approved, true);

  // Duplicate Food approval rejected with 409
  const foodDup = await fetch(`${baseUrl}/api/cart/food/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ humanConfirmed: true }),
  });
  assert.equal(foodDup.status, 409);

  // Over-budget plan requires explicit overBudgetConfirmed: true
  const overPlan = await fetch(`${baseUrl}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...DEFAULT_PRESET, headcount: 150, budgetPerHead: 50 }),
  });
  assert.equal(overPlan.status, 200);
  assert.equal((await overPlan.json()).plan.withinBudget, false);

  const overBlocked = await fetch(`${baseUrl}/api/cart/food/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ humanConfirmed: true }),
  });
  assert.equal(overBlocked.status, 400);

  const overTruthyStr = await fetch(`${baseUrl}/api/cart/food/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ humanConfirmed: true, overBudgetConfirmed: 'true' }),
  });
  assert.equal(overTruthyStr.status, 400);

  const overAllowed = await fetch(`${baseUrl}/api/cart/food/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ humanConfirmed: true, overBudgetConfirmed: true }),
  });
  assert.equal(overAllowed.status, 200);
  const overJson = await overAllowed.json();
  assert.equal(overJson.approval.status, 'SIMULATED_CONFIRMED');
  assert.equal(overJson.invoicePack.foodInvoices.every((i) => i.approved), true);
});

test('OAuth routes block __proto__/invalid servers with 400 JSON without prototype pollution', async () => {
  const protoStart = await fetch(`${baseUrl}/api/oauth/__proto__/start`);
  assert.equal(protoStart.status, 400);
  assert.match(protoStart.headers.get('content-type') || '', /application\/json/);

  const invalidStart = await fetch(`${baseUrl}/api/oauth/invalid/start`);
  assert.equal(invalidStart.status, 400);
  assert.match(invalidStart.headers.get('content-type') || '', /application\/json/);

  const protoDisconnect = await fetch(`${baseUrl}/api/oauth/__proto__/disconnect`, {
    method: 'POST',
  });
  assert.equal(protoDisconnect.status, 400);
  assert.match(protoDisconnect.headers.get('content-type') || '', /application\/json/);

  const protoCallback = await fetch(`${baseUrl}/api/oauth/__proto__/callback`, {
    redirect: 'manual',
  });
  assert.equal(protoCallback.status, 400);
  assert.match(protoCallback.headers.get('content-type') || '', /application\/json/);

  // Callback with missing/empty code or state redirects browser to /?oauthError=... (API-07)
  for (const qs of ['', '?code=&state=abc', '?code=abc&state=']) {
    const cb = await fetch(`${baseUrl}/api/oauth/food/callback${qs}`, { redirect: 'manual' });
    assert.equal(cb.status, 302, `callback${qs}`);
    assert.match(cb.headers.get('location') || '', /oauthError=Missing/);
    assert.match(cb.headers.get('set-cookie') || '', /Max-Age=0/);
  }

  // Callback without state cookie must reject and clear cookie (MCP-05)
  const noCookieCb = await fetch(`${baseUrl}/api/oauth/food/callback?code=abc&state=xyz`, {
    redirect: 'manual',
  });
  assert.equal(noCookieCb.status, 302);
  assert.match(noCookieCb.headers.get('location') || '', /oauthError=Missing\+OAuth\+state\+cookie/);
  assert.match(noCookieCb.headers.get('set-cookie') || '', /Max-Age=0/);

  // Callback forwards error_description on OAuth error (MCP-08)
  const errDescCb = await fetch(
    `${baseUrl}/api/oauth/food/callback?error=access_denied&error_description=User+cancelled+OTP`,
    { redirect: 'manual' },
  );
  assert.equal(errDescCb.status, 302);
  assert.match(
    errDescCb.headers.get('location') || '',
    /oauthError=access_denied%3A\+User\+cancelled\+OTP/,
  );

  // Refresh endpoint rejects invalid server (400), cross-origin (403), and returns ok:false when disconnected
  const badRef = await fetch(`${baseUrl}/api/oauth/invalid/refresh`, { method: 'POST' });
  assert.equal(badRef.status, 400);
  const crossRef = await fetch(`${baseUrl}/api/oauth/food/refresh`, {
    method: 'POST',
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(crossRef.status, 403);
  const discRef = await fetch(`${baseUrl}/api/oauth/food/refresh`, { method: 'POST' });
  assert.equal(discRef.status, 200);
  const discRefJson = await discRef.json();
  assert.equal(discRefJson.ok, false);
  assert.equal(discRefJson.mcp.food.mode, 'simulated');

  assert.equal(Object.getPrototypeOf({}), Object.prototype);
  assert.equal(({}).accessToken, undefined);
});

test('POST /api/oauth/:server/refresh rotates refresh_token and updates expiresAt safely', async () => {
  const REAL_FETCH = globalThis.fetch;
  const mcp = await import('./mcp.js');
  const jsonRes = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith(baseUrl)) return REAL_FETCH(url, init);
    if (u.endsWith('/auth/logout') || init.method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    if (u.endsWith('/.well-known/oauth-authorization-server')) {
      return jsonRes({
        issuer: 'https://mcp.swiggy.com/auth',
        authorization_endpoint: 'https://mcp.swiggy.com/auth/authorize',
        token_endpoint: 'https://mcp.swiggy.com/auth/token',
        registration_endpoint: 'https://mcp.swiggy.com/auth/register',
      });
    }
    if (u.endsWith('/auth/register')) return jsonRes({ client_id: 'cid-api-ref' });
    if (u.endsWith('/auth/token')) {
      const p = new URLSearchParams(init.body.toString());
      if (p.get('grant_type') === 'authorization_code') {
        return jsonRes({ access_token: 'api-tok-1', refresh_token: 'api-rt-1', expires_in: 120 });
      }
      if (p.get('grant_type') === 'refresh_token') {
        assert.equal(p.get('refresh_token'), 'api-rt-1');
        return jsonRes({ access_token: 'api-tok-2', refresh_token: 'api-rt-2', expires_in: 3600 });
      }
    }
    return jsonRes({ error: `unexpected ${u}` }, 500);
  };

  try {
    const { state } = await mcp.startOAuthFlow('im', `${baseUrl}/api/oauth/im/callback`);
    await mcp.completeOAuthFlow('im', 'c-api-ref', state, state);

    const refRes = await fetch(`${baseUrl}/api/oauth/im/refresh`, { method: 'POST' });
    assert.equal(refRes.status, 200);
    const refJson = await refRes.json();
    assert.equal(refJson.ok, true);
    assert.equal(refJson.mcp.im.mode, 'live');
    assert.equal(refJson.mcp.im.canRefresh, true);
    assert.ok(refJson.mcp.im.expiresInSeconds > 3500);
    assert.equal('accessToken' in refJson.mcp.im, false);
    assert.equal('refreshToken' in refJson.mcp.im, false);
  } finally {
    mcp.disconnectMcp('im');
    globalThis.fetch = REAL_FETCH;
  }
});

test('sequential 2-kitchen Food approval enforces restaurantIndex validation, staging gate, and per-kitchen 409 idempotency', async () => {
  const REAL_FETCH = globalThis.fetch;
  const mcp = await import('./mcp.js');
  let placeOrderCount = 0;

  const jsonRes = (body, status = 200, extraHeaders = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', ...extraHeaders },
    });

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith(baseUrl)) {
      return REAL_FETCH(url, init);
    }
    if (init.method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    if (u.endsWith('/.well-known/oauth-authorization-server')) {
      return jsonRes({
        issuer: 'https://mcp.swiggy.com/auth',
        authorization_endpoint: 'https://mcp.swiggy.com/auth/authorize',
        token_endpoint: 'https://mcp.swiggy.com/auth/token',
        registration_endpoint: 'https://mcp.swiggy.com/auth/register',
      });
    }
    if (u.endsWith('/auth/register')) {
      return jsonRes({ client_id: 'cid-food-seq' });
    }
    if (u.endsWith('/auth/token')) {
      return jsonRes({ access_token: 'tok-food-seq' });
    }
    const body = JSON.parse(init.body);
    if (body.method === 'initialize') {
      return jsonRes(
        { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-03-26' } },
        200,
        { 'mcp-session-id': 'sess-food-seq' },
      );
    }
    if (body.method === 'notifications/initialized') {
      return new Response(null, { status: 202 });
    }
    const tool = body.params?.name;
    const args = body.params?.arguments || {};
    if (tool === 'get_addresses') {
      return jsonRes({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            addresses: [
              { id: 'addr_seq_1', addressLine: 'Main Auditorium', annotation: 'Campus', lat: 12.93, lng: 77.61 },
            ],
          },
        },
      });
    }
    if (tool === 'search_restaurants') {
      return jsonRes({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            restaurants: [
              { id: 'r_seq_1', name: 'Seq Kitchen 1', cuisines: ['Biryani'], availabilityStatus: 'OPEN' },
              { id: 'r_seq_2', name: 'Seq Kitchen 2', cuisines: ['Thali'], availabilityStatus: 'OPEN' },
            ],
          },
        },
      });
    }
    if (tool === 'get_restaurant_menu') {
      const p = args.restaurantId;
      return jsonRes({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            items: [
              { id: `${p}_v`, name: 'Veg Box', price: 140, isVeg: true, inStock: true },
              { id: `${p}_nv`, name: 'Non-Veg Box', price: 170, isVeg: false, inStock: true },
            ],
          },
        },
      });
    }
    if (tool === 'update_food_cart') {
      return jsonRes({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            data: {
              cart_id: `fc_${args.restaurantId}`,
              item_count: args.cartItems.reduce((s, i) => s + i.quantity, 0),
              pricing: { item_total: 10000, delivery_charge: 0, taxes_and_charges: 500, to_pay: 10500 },
            },
          },
        },
      });
    }
    if (tool === 'place_food_order') {
      placeOrderCount += 1;
      return jsonRes({
        jsonrpc: '2.0',
        id: body.id,
        result: { structuredContent: { orderIds: [`LIVE-ORD-${placeOrderCount}`] } },
      });
    }
    return jsonRes({ error: `unexpected tool: ${tool}` }, 500);
  };

  try {
    const { state } = await mcp.startOAuthFlow('food', `${baseUrl}/api/oauth/food/callback`);
    await mcp.completeOAuthFlow('food', 'code-seq', state, state);

    const planRes = await fetch(`${baseUrl}/api/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...DEFAULT_PRESET, campusDropPoint: 'addr_seq_1' }),
    });
    assert.equal(planRes.status, 200);
    const planJson = await planRes.json();
    assert.equal(planJson.foodCart.sequentialStaging, true);
    assert.equal(planJson.foodCart.restaurants[0].stageStatus, 'staged');
    assert.equal(planJson.foodCart.restaurants[1].stageStatus, 'queued');

    // Invalid or omitted restaurantIndex values rejected with 400
    for (const badIdx of [undefined, null, -1, 2, '0', 1.5]) {
      const payload =
        badIdx === undefined
          ? { humanConfirmed: true }
          : { humanConfirmed: true, restaurantIndex: badIdx };
      const badRes = await fetch(`${baseUrl}/api/cart/food/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(badRes.status, 400, `Expected 400 for restaurantIndex=${JSON.stringify(badIdx)}`);
    }

    // Kitchen 2 is still queued -> approving it must return 409
    const k2Queued = await fetch(`${baseUrl}/api/cart/food/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ humanConfirmed: true, restaurantIndex: 1 }),
    });
    assert.equal(k2Queued.status, 409);
    assert.equal(placeOrderCount, 0);

    // Approve Kitchen 1 -> 200, ordered
    const k1Ok = await fetch(`${baseUrl}/api/cart/food/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ humanConfirmed: true, restaurantIndex: 0 }),
    });
    assert.equal(k1Ok.status, 200);
    const k1Json = await k1Ok.json();
    assert.equal(k1Json.foodCart.restaurants[0].stageStatus, 'ordered');
    assert.equal(k1Json.approvals.food, null);
    assert.equal(k1Json.invoicePack.foodInvoices[0].approved, true);
    assert.equal(k1Json.invoicePack.foodInvoices[1].approved, false);
    assert.equal(placeOrderCount, 1);

    // Re-approving Kitchen 1 -> 409 (no double place_food_order)
    const k1Dup = await fetch(`${baseUrl}/api/cart/food/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ humanConfirmed: true, restaurantIndex: 0 }),
    });
    assert.equal(k1Dup.status, 409);
    assert.equal(placeOrderCount, 1);

    // Re-staging already-approved Kitchen 1 -> 409
    const restageK1 = await fetch(`${baseUrl}/api/cart/food/stage/0`, { method: 'POST' });
    assert.equal(restageK1.status, 409);

    // Stage Kitchen 2 -> 200, then approve Kitchen 2 -> 200 & approvals.food.approved === true
    const stageK2 = await fetch(`${baseUrl}/api/cart/food/stage/1`, { method: 'POST' });
    assert.equal(stageK2.status, 200);

    const k2Ok = await fetch(`${baseUrl}/api/cart/food/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ humanConfirmed: true, restaurantIndex: 1 }),
    });
    assert.equal(k2Ok.status, 200);
    const k2Json = await k2Ok.json();
    assert.equal(k2Json.approvals.food.approved, true);
    assert.equal(placeOrderCount, 2);

    // Re-approving Kitchen 2 -> 409
    const k2Dup = await fetch(`${baseUrl}/api/cart/food/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ humanConfirmed: true, restaurantIndex: 1 }),
    });
    assert.equal(k2Dup.status, 409);
    assert.equal(placeOrderCount, 2);
  } finally {
    mcp.disconnectMcp('food');
    mcp.clearLiveSearchCache();
    globalThis.fetch = REAL_FETCH;
    await REAL_FETCH(`${baseUrl}/api/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventType: 'Hackathon',
        headcount: 150,
        budgetPerHead: 200,
        vegPercent: 70,
        allergies: ['peanuts'],
        targetTime: '13:00',
        campusDropPoint: 'addr_campus_audi',
      }),
    }).catch(() => {});
  }
});
