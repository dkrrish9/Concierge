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
  assert.equal('clientId' in json.mcp.food, false);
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

  assert.equal(Object.getPrototypeOf({}), Object.prototype);
  assert.equal(({}).accessToken, undefined);
});
