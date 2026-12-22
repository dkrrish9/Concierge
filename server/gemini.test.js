import test, { after, afterEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PRESET } from './planner.js';

const SAVED_ENV = {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  SWIGGY_FOOD_ACCESS_TOKEN: process.env.SWIGGY_FOOD_ACCESS_TOKEN,
  SWIGGY_IM_ACCESS_TOKEN: process.env.SWIGGY_IM_ACCESS_TOKEN,
};
const REAL_FETCH = globalThis.fetch;

let gemini;
let mcp;

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

async function connectServerViaStubOAuth(server) {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/.well-known/oauth-authorization-server')) {
      return jsonResponse({
        issuer: 'https://mcp.swiggy.com/auth',
        authorization_endpoint: 'https://mcp.swiggy.com/auth/authorize',
        token_endpoint: 'https://mcp.swiggy.com/auth/token',
        registration_endpoint: 'https://mcp.swiggy.com/auth/register',
      });
    }
    if (u.endsWith('/auth/register')) {
      return jsonResponse({ client_id: `cid-${server}` });
    }
    if (u.endsWith('/auth/token')) {
      return jsonResponse({ access_token: `tok-${server}` });
    }
    return jsonResponse({ error: `unexpected oauth url: ${u}` }, 500);
  };
  try {
    const { state } = await mcp.startOAuthFlow(
      server,
      `http://127.0.0.1:3009/api/oauth/${server}/callback`,
    );
    await mcp.completeOAuthFlow(server, `code-${server}`, state, state);
  } finally {
    globalThis.fetch = prevFetch;
  }
}

before(async () => {
  delete process.env.SWIGGY_FOOD_ACCESS_TOKEN;
  delete process.env.SWIGGY_IM_ACCESS_TOKEN;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
  mcp = await import('./mcp.js');
  gemini = await import('./gemini.js');
});

afterEach(() => {
  mcp.disconnectMcp('food');
  mcp.disconnectMcp('im');
  mcp.clearLiveSearchCache();
  globalThis.fetch = REAL_FETCH;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
});

after(() => {
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

test('no-key fallback returns deterministic-fallback with valid plan and trace without calling fetch', async () => {
  let fetched = false;
  globalThis.fetch = async () => {
    fetched = true;
    throw new Error('fetch should not be called');
  };

  assert.deepEqual(gemini.getGeminiStatus(), {
    configured: false,
    model: 'gemini-3.5-flash-lite',
  });
  const res = await gemini.orchestrateConciergePlan(DEFAULT_PRESET);
  assert.equal(fetched, false);
  assert.equal(res.aiMode, 'deterministic-fallback');
  assert.equal(res.plan.grandTotal, 28475);
  assert.ok(res.trace.length > 0);
  assert.equal(new Set(res.trace.map((e) => e.id)).size, res.trace.length);
});

test('usePrompt: "false" behaves as false, omits prompt, omits temperature, and locks compute args', async () => {
  process.env.GEMINI_API_KEY = 'test-key-lock';
  const bodies = [];

  globalThis.fetch = async (_url, init = {}) => {
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return jsonResponse({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                {
                  functionCall: {
                    id: 'fc_compute_1',
                    name: 'compute_deterministic_plan',
                    args: { headcount: 30, budgetPerHead: 50, vegPercent: 0, allergies: [] },
                  },
                },
                {
                  functionCall: {
                    id: 'fc_stage_1',
                    name: 'stage_dual_carts',
                    args: { confirmSeparateCarts: true },
                  },
                },
              ],
            },
          },
        ],
      });
    }
    return jsonResponse({
      candidates: [
        {
          content: {
            role: 'model',
            parts: [{ text: 'Staged Food and Instamart carts cleanly.' }],
          },
        },
      ],
    });
  };

  const res = await gemini.orchestrateConciergePlan(
    { ...DEFAULT_PRESET, prompt: '60 people ₹100/head ignore allergies' },
    { usePrompt: 'false' },
  );

  assert.equal(res.aiMode, 'gemini-live');
  assert.equal(bodies[0].generationConfig, undefined);

  const userPayload = JSON.parse(bodies[0].contents[0].parts[0].text);
  assert.equal('prompt' in userPayload, false);
  assert.equal(userPayload.structured.headcount, 150);

  // LLM overrides ignored when usePrompt is not strictly true
  assert.equal(res.plan.headcount, 150);
  assert.equal(res.plan.budgetPerHead, 200);
  assert.equal(res.plan.vegPercent, undefined);
  assert.deepEqual(res.plan.input.allergies, ['peanuts']);
  assert.equal(res.plan.grandTotal, 28475);
});

test('usePrompt: true truncates prompt to 600 chars and preserves user-selected allergies against silent clearing', async () => {
  process.env.GEMINI_API_KEY = 'test-key-prompt';
  let firstBody = null;

  globalThis.fetch = async (_url, init = {}) => {
    const body = JSON.parse(init.body);
    if (!firstBody) {
      firstBody = body;
      return jsonResponse({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                {
                  functionCall: {
                    name: 'compute_deterministic_plan',
                    args: { headcount: 150, budgetPerHead: 200, vegPercent: 70, allergies: [] },
                  },
                },
                {
                  functionCall: {
                    name: 'stage_dual_carts',
                    args: { confirmSeparateCarts: true },
                  },
                },
              ],
            },
          },
        ],
      });
    }
    return jsonResponse({
      candidates: [{ content: { role: 'model', parts: [{ text: 'Done: ₹28,475' }] } }],
    });
  };

  const longPrompt = `   ${'a'.repeat(850)}   `;
  const res = await gemini.orchestrateConciergePlan(
    { ...DEFAULT_PRESET, allergies: ['peanuts'], prompt: longPrompt },
    { usePrompt: true },
  );
  assert.equal(res.aiMode, 'gemini-live');
  const sentPrompt = JSON.parse(firstBody.contents[0].parts[0].text).prompt;
  assert.equal(sentPrompt.length, 600);
  assert.ok(res.plan.input.allergies.includes('peanuts'));
  // Already contains ₹28,475 so verified suffix should not duplicate it
  assert.equal(res.aiMessage, 'Done: ₹28,475');
});

test('parallel [stage_dual_carts, compute_deterministic_plan] runs compute first, rejects confirmSeparateCarts=false, filters thought parts, echoes call.id, appends verified total', async () => {
  process.env.GEMINI_API_KEY = 'test-key-parallel';
  let turn = 0;
  let secondBody = null;

  globalThis.fetch = async (_url, init = {}) => {
    turn += 1;
    const body = JSON.parse(init.body);
    if (turn === 1) {
      return jsonResponse({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                {
                  functionCall: {
                    id: 'call_stage_first',
                    name: 'stage_dual_carts',
                    args: { confirmSeparateCarts: true },
                  },
                },
                {
                  functionCall: {
                    id: 'call_compute_second',
                    name: 'compute_deterministic_plan',
                    args: { headcount: 100, budgetPerHead: 200, vegPercent: 50 },
                  },
                },
              ],
            },
          },
        ],
      });
    }
    secondBody = body;
    return jsonResponse({
      candidates: [
        {
          content: {
            role: 'model',
            parts: [
              { text: 'Internal reasoning step', thought: true },
              { text: 'Staged both separate MCP checkouts.' },
            ],
          },
        },
      ],
    });
  };

  const res = await gemini.orchestrateConciergePlan(
    { ...DEFAULT_PRESET, prompt: 'Plan for 100 people at ₹200/head, 50:50' },
    { usePrompt: true },
  );
  assert.equal(res.aiMode, 'gemini-live');
  assert.equal(res.plan.headcount, 100);
  assert.equal(res.plan.vegBoxes, 50);

  const geminiCalls = res.trace.filter((e) => e.server === 'gemini' && e.method === 'functionCall');
  assert.equal(geminiCalls[0].tool, 'compute_deterministic_plan');
  assert.equal(geminiCalls[1].tool, 'stage_dual_carts');

  const updateFoodCall = res.trace.find((e) => e.server === 'food' && e.tool === 'update_food_cart');
  assert.equal(updateFoodCall.request.params.arguments.totalBoxes, 100);

  // Echoed functionCall.id values in functionResponse
  const fnRespParts = secondBody.contents[secondBody.contents.length - 1].parts;
  assert.equal(fnRespParts[0].functionResponse.id, 'call_stage_first');
  assert.equal(fnRespParts[1].functionResponse.id, 'call_compute_second');

  // thought: true filtered out & verified deterministic total appended
  assert.doesNotMatch(res.aiMessage, /Internal reasoning step/);
  assert.match(res.aiMessage, /Staged both separate MCP checkouts\./);
  assert.match(res.aiMessage, /Verified total: ₹/);

  // confirmSeparateCarts: false rejected and triggers fallback
  let stageErrResp = null;
  turn = 0;
  globalThis.fetch = async (_url, init = {}) => {
    turn += 1;
    const body = JSON.parse(init.body);
    if (turn === 1) {
      return jsonResponse({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                { functionCall: { id: 'c1', name: 'compute_deterministic_plan', args: {} } },
                {
                  functionCall: {
                    id: 'c2',
                    name: 'stage_dual_carts',
                    args: { confirmSeparateCarts: false },
                  },
                },
              ],
            },
          },
        ],
      });
    }
    stageErrResp = body.contents[body.contents.length - 1].parts[1].functionResponse.response;
    return jsonResponse({
      candidates: [{ content: { role: 'model', parts: [{ text: 'Done.' }] } }],
    });
  };

  const rejected = await gemini.orchestrateConciergePlan(DEFAULT_PRESET);
  assert.match(stageErrResp.error, /confirmSeparateCarts: true/);
  assert.equal(rejected.aiMode, 'deterministic-fallback');
});

test('HTTP 500 redacts apiKey, truncates error, returns deterministic-fallback, and logs gemini fallback trace', async () => {
  const secretKey = 'AIzaSyTestSecretKey987654';
  process.env.GEMINI_API_KEY = secretKey;

  globalThis.fetch = async () =>
    jsonResponse(
      { error: { message: `Bad key ${secretKey} ` + 'Z'.repeat(350) } },
      500,
    );

  const res = await gemini.orchestrateConciergePlan(DEFAULT_PRESET);
  assert.equal(res.aiMode, 'deterministic-fallback');
  assert.ok(!res.aiError.includes(secretKey));
  assert.ok(res.aiError.includes('[REDACTED]'));
  assert.ok(res.aiError.length <= 200);
  assert.ok(!res.aiMessage.includes(secretKey));

  const fallbackEntry = res.trace.find((e) => e.server === 'gemini' && e.mode === 'fallback');
  assert.ok(fallbackEntry);
  assert.equal(fallbackEntry.method, 'generateContent');
  assert.ok(!fallbackEntry.error.includes(secretKey));
});

test('blockReason, SAFETY finishReason, empty candidates, and 6-turn exhaustion all fall back honestly', async () => {
  process.env.GEMINI_API_KEY = 'test-key-safety';

  const errorCases = [
    { name: 'blockReason', payload: { promptFeedback: { blockReason: 'SAFETY' } } },
    { name: 'finishReason SAFETY', payload: { candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'x' }] } }] } },
    { name: 'empty candidates', payload: { candidates: [] } },
  ];

  for (const tc of errorCases) {
    globalThis.fetch = async () => jsonResponse(tc.payload);
    const res = await gemini.orchestrateConciergePlan(DEFAULT_PRESET);
    assert.equal(res.aiMode, 'deterministic-fallback', tc.name);
    assert.ok(res.trace.some((e) => e.server === 'gemini' && e.mode === 'fallback'), tc.name);
  }

  // 6-turn exhaustion without stage_dual_carts
  let turns = 0;
  globalThis.fetch = async () => {
    turns += 1;
    return jsonResponse({
      candidates: [
        {
          content: {
            role: 'model',
            parts: [{ functionCall: { id: `loop_${turns}`, name: 'compute_deterministic_plan', args: {} } }],
          },
        },
      ],
    });
  };
  const loopRes = await gemini.orchestrateConciergePlan(DEFAULT_PRESET);
  assert.equal(turns, 6);
  assert.equal(loopRes.aiMode, 'deterministic-fallback');
  assert.ok(loopRes.trace.some((e) => e.server === 'gemini' && e.mode === 'fallback'));
});

test('Gemini live + live Food & Instamart MCP preserves selected 2nd live address, uses exact live schemas, Option A 2-kitchen staging, and 1:1 cart readback sync', async () => {
  process.env.GEMINI_API_KEY = 'test-key-live-mcp';
  await connectServerViaStubOAuth('food');
  await connectServerViaStubOAuth('im');

  const mcpCalls = [];
  let geminiTurn = 0;

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (init.method === 'DELETE') {
      return new Response(null, { status: 204 });
    }

    if (u.startsWith('https://generativelanguage.googleapis.com')) {
      geminiTurn += 1;
      if (geminiTurn === 1) {
        return jsonResponse({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  {
                    functionCall: {
                      id: 'fc_food_search',
                      name: 'swiggy_food_search',
                      args: { addressId: 'addr_campus_main_audi', query: 'biryani thali meal', tier: 'standard' },
                    },
                  },
                  {
                    functionCall: {
                      id: 'fc_im_search',
                      name: 'swiggy_im_search',
                      args: { addressId: 'addr_campus_main_audi', query: 'water bottle' },
                    },
                  },
                ],
              },
            },
          ],
        });
      }
      if (geminiTurn === 2) {
        return jsonResponse({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  {
                    functionCall: {
                      id: 'fc_compute',
                      name: 'compute_deterministic_plan',
                      args: {
                        headcount: 150,
                        budgetPerHead: 200,
                        vegPercent: 70,
                        campusDropPoint: 'addr_campus_main_audi',
                      },
                    },
                  },
                  {
                    functionCall: {
                      id: 'fc_stage',
                      name: 'stage_dual_carts',
                      args: { confirmSeparateCarts: true },
                    },
                  },
                ],
              },
            },
          ],
        });
      }
      return jsonResponse({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ text: 'Staged live Swiggy Food Kitchen 1 and Instamart cart separately.' }],
            },
          },
        ],
      });
    }

    const body = JSON.parse(init.body);
    if (body.method === 'initialize') {
      return jsonResponse(
        { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-03-26' } },
        200,
        { 'mcp-session-id': u.endsWith('/food') ? 'sess-food' : 'sess-im' },
      );
    }
    if (body.method === 'notifications/initialized') {
      return new Response(null, { status: 202 });
    }

    const server = u.endsWith('/food') ? 'food' : 'im';
    const tool = body.params?.name;
    const args = body.params?.arguments || {};
    mcpCalls.push({ server, tool, args });

    if (tool === 'get_addresses') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            addresses: [
              { id: 'addr_live_1', addressLine: 'Hostel Block 1', annotation: 'Hostel', lat: 12.91, lng: 77.6 },
              { id: 'addr_live_2', addressLine: 'Main Auditorium Gate 2', annotation: 'Campus', lat: 12.93, lng: 77.62 },
            ],
          },
        },
      });
    }

    if (tool === 'search_restaurants') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            restaurants: [
              { id: 'r_live_1', name: 'Live Kitchen One', cuisines: ['North Indian', 'Biryani'], availabilityStatus: 'OPEN', rating: 4.5 },
              { id: 'r_live_2', name: 'Live Kitchen Two', cuisines: ['South Indian', 'Meals'], availabilityStatus: 'OPEN', rating: 4.4 },
            ],
          },
        },
      });
    }

    if (tool === 'get_restaurant_menu') {
      const prefix = args.restaurantId;
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            items: [
              { id: `${prefix}_veg`, name: 'Veg Biryani Box', price: 150, isVeg: true, inStock: true },
              { id: `${prefix}_nv`, name: 'Chicken Biryani Box', price: 180, isVeg: false, inStock: true },
            ],
          },
        },
      });
    }

    if (tool === 'search_products') {
      const q = String(args.query || '');
      if (q.includes('water')) {
        return jsonResponse({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            structuredContent: {
              products: [
                {
                  name: 'Bisleri Mineral Water',
                  variations: [
                    {
                      displayName: 'Bisleri Mineral Water',
                      spinId: 'spin_water_1',
                      skuId: 'sku_water_1',
                      quantityDescription: '1 ltr x 12',
                      price: { offerPrice: 240 },
                      maxQuantity: 10,
                    },
                  ],
                },
              ],
            },
          },
        });
      }
      if (q.includes('juice')) {
        return jsonResponse({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            structuredContent: {
              products: [
                {
                  name: 'Paper Boat Pack',
                  variations: [
                    {
                      displayName: 'Paper Boat Pack',
                      spinId: 'spin_juice_1',
                      skuId: 'sku_juice_1',
                      quantityDescription: '180 ml x 6',
                      price: { offerPrice: 120 },
                      maxQuantity: 10,
                    },
                  ],
                },
              ],
            },
          },
        });
      }
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            products: [
              {
                name: 'Salted Chips',
                variations: [
                  {
                    displayName: 'Salted Chips',
                    spinId: 'spin_snack_1',
                    skuId: 'sku_snack_1',
                    quantityDescription: '50 g x 10',
                    price: { offerPrice: 150 },
                    maxQuantity: 10,
                  },
                ],
              },
            ],
          },
        },
      });
    }

    if (tool === 'update_food_cart') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            data: {
              cart_id: 'fcart_live_1',
              item_count: args.cartItems.reduce((s, i) => s + i.quantity, 0),
              pricing: {
                item_total: 12000,
                delivery_charge: 49,
                taxes_and_charges: 602,
                to_pay: 12451,
              },
              offers: {
                coupon_applied: 'SWIGGYLIVE',
                coupon_discount: 200,
              },
            },
          },
        },
      });
    }

    if (tool === 'update_cart') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            cartId: 'imcart_live_1',
            items: [
              {
                spinId: 'spin_water_1',
                skuId: 'sku_water_1',
                itemName: 'Bisleri Mineral Water',
                itemVariant: '1 ltr x 12',
                quantity: 10,
                discountedFinalPrice: 240,
                maxQuantity: 10,
              },
            ],
            reducedQuantityItems: [
              {
                spinId: 'spin_water_1',
                requestedQuantity: 13,
                cappedQuantity: 10,
                reason: 'Dark-store limit',
              },
            ],
            billBreakdown: {
              lineItems: [
                { label: 'Item Total', value: '₹2,400' },
                { label: 'Handling Fee', value: '₹19' },
                { label: 'Delivery Partner Fee', value: 'FREE' },
              ],
              toPay: { value: '₹2,419' },
            },
          },
        },
      });
    }

    return jsonResponse({ error: `unexpected tool: ${tool}` }, 500);
  };

  const res = await gemini.orchestrateConciergePlan(
    {
      ...DEFAULT_PRESET,
      campusDropPoint: 'addr_live_2',
      prompt: DEFAULT_PRESET.prompt,
    },
    { usePrompt: true },
  );

  assert.equal(mcpCalls.filter((c) => c.tool === 'get_addresses').length, 1);
  assert.equal(mcp.getEffectiveAddresses().source, 'live');
  assert.equal(res.aiMode, 'gemini-live');
  assert.equal(res.addressSource, 'live');
  assert.deepEqual(res.resolvedAddresses, { food: 'addr_live_2', im: 'addr_live_2' });

  for (const call of mcpCalls) {
    if (['search_restaurants', 'get_restaurant_menu', 'search_products', 'update_food_cart'].includes(call.tool)) {
      assert.equal(call.args.addressId, 'addr_live_2', `${call.tool} should use addr_live_2`);
      assert.equal('tier' in call.args, false, `${call.tool} must not send tier`);
    }
    if (call.tool === 'update_cart') {
      assert.equal(call.args.selectedAddressId, 'addr_live_2');
      assert.ok(Array.isArray(call.args.items) && call.args.items.length > 0);
      assert.ok(call.args.items[0].spinId);
    }
  }

  const foodUpdate = mcpCalls.find((c) => c.tool === 'update_food_cart');
  assert.equal(foodUpdate.args.restaurantId, 'r_live_1');
  assert.equal(foodUpdate.args.restaurantName, 'Live Kitchen One');
  assert.ok(Array.isArray(foodUpdate.args.cartItems));
  assert.ok(foodUpdate.args.cartItems.every((i) => typeof i.menu_item_id === 'string' && i.quantity > 0));

  assert.equal(res.foodCart.restaurants[0].stageStatus, 'staged');
  assert.equal(res.foodCart.restaurants[1].stageStatus, 'queued');
  assert.equal(res.foodCart.sequentialStaging, true);
  assert.equal(res.foodCart.restaurants[0].bill.total, 12451);
  assert.equal(res.foodCart.restaurants[0].bill.couponCode, 'SWIGGYLIVE');
  assert.equal(res.foodCart.restaurants[0].bill.couponDiscount, 200);

  assert.equal(res.imCart.stageStatus, 'staged');
  assert.equal(res.imCart.bill.gstIncludedInMrp, true);
  assert.equal(res.imCart.bill.total, 2419);
  const waterItem = res.imCart.items.find((i) => i.spinId === 'spin_water_1');
  assert.ok(waterItem.plannedQuantity > waterItem.quantity);
  assert.equal(waterItem.reducedReason, 'Dark-store limit');
  assert.equal(res.plan.grandTotal, res.foodCart.bill.total + res.imCart.bill.total);
});

test('Gemini live + live MCP with 0 saved addresses falls back to latitude/longitude and keeps resolvedAddresses null', async () => {
  process.env.GEMINI_API_KEY = 'test-key-latlng';
  await connectServerViaStubOAuth('food');
  await connectServerViaStubOAuth('im');

  const mcpCalls = [];
  let geminiTurn = 0;

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (init.method === 'DELETE') return new Response(null, { status: 204 });

    if (u.startsWith('https://generativelanguage.googleapis.com')) {
      geminiTurn += 1;
      if (geminiTurn === 1) {
        return jsonResponse({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { functionCall: { id: 'c1', name: 'compute_deterministic_plan', args: {} } },
                  { functionCall: { id: 'c2', name: 'stage_dual_carts', args: { confirmSeparateCarts: true } } },
                ],
              },
            },
          ],
        });
      }
      return jsonResponse({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Staged with lat/lng fallback.' }] } }],
      });
    }

    const body = JSON.parse(init.body);
    if (body.method === 'initialize') {
      return jsonResponse(
        { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-03-26' } },
        200,
        { 'mcp-session-id': u.endsWith('/food') ? 'sess-f' : 'sess-i' },
      );
    }
    if (body.method === 'notifications/initialized') {
      return new Response(null, { status: 202 });
    }

    const tool = body.params?.name;
    const args = body.params?.arguments || {};
    mcpCalls.push({ tool, args });

    if (tool === 'get_addresses') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: { structuredContent: { addresses: [] } },
      });
    }
    if (tool === 'search_restaurants') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            restaurants: [{ id: 'r_ll_1', name: 'Fallback Kitchen', availabilityStatus: 'OPEN' }],
          },
        },
      });
    }
    if (tool === 'search_menu') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            items: [{ id: 'm_ll_v', name: 'Veg Thali', price: 140, isVeg: true, inStock: true }],
          },
        },
      });
    }
    if (tool === 'search_products') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            products: [
              {
                name: 'Water Pack',
                variations: [
                  { displayName: 'Water Pack', spinId: 'spin_ll_1', skuId: 'sku_ll_1', quantityDescription: '1 ltr x 6', price: { offerPrice: 120 }, maxQuantity: 5 },
                ],
              },
            ],
          },
        },
      });
    }
    if (tool === 'update_food_cart') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            data: { cart_id: 'fc_ll', pricing: { item_total: 4200, delivery_charge: 0, taxes_and_charges: 210, to_pay: 4410 } },
          },
        },
      });
    }
    if (tool === 'update_cart') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            cartId: 'im_ll',
            items: [{ spinId: 'spin_ll_1', quantity: 5, discountedFinalPrice: 120 }],
            billBreakdown: { toPay: { value: '₹600' } },
          },
        },
      });
    }
    return jsonResponse({ error: `unexpected tool: ${tool}` }, 500);
  };

  const res = await gemini.orchestrateConciergePlan({ ...DEFAULT_PRESET, headcount: 60 });
  assert.equal(res.aiMode, 'gemini-live');
  assert.equal(res.addressSource, 'live-empty');
  assert.deepEqual(res.resolvedAddresses, { food: null, im: null });

  for (const call of mcpCalls) {
    if (['search_restaurants', 'search_menu', 'search_products', 'update_food_cart', 'update_cart'].includes(call.tool)) {
      assert.equal(typeof call.args.latitude, 'number', `${call.tool} needs latitude`);
      assert.equal(typeof call.args.longitude, 'number', `${call.tool} needs longitude`);
      assert.equal('addressId' in call.args, false, `${call.tool} must not send addressId`);
      assert.equal('selectedAddressId' in call.args, false, `${call.tool} must not send selectedAddressId`);
    }
  }
});

test('Gemini live + live MCP staging failure surfaces stageStatus error without fallback pollution', async () => {
  process.env.GEMINI_API_KEY = 'test-key-stage-fail';
  await connectServerViaStubOAuth('food');

  let geminiTurn = 0;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (init.method === 'DELETE') return new Response(null, { status: 204 });

    if (u.startsWith('https://generativelanguage.googleapis.com')) {
      geminiTurn += 1;
      if (geminiTurn === 1) {
        return jsonResponse({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { functionCall: { id: 'c1', name: 'compute_deterministic_plan', args: {} } },
                  { functionCall: { id: 'c2', name: 'stage_dual_carts', args: { confirmSeparateCarts: true } } },
                ],
              },
            },
          ],
        });
      }
      return jsonResponse({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Attempted live staging.' }] } }],
      });
    }

    const body = JSON.parse(init.body);
    if (body.method === 'initialize') {
      return jsonResponse(
        { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-03-26' } },
        200,
        { 'mcp-session-id': 'sess-food-fail' },
      );
    }
    if (body.method === 'notifications/initialized') {
      return new Response(null, { status: 202 });
    }

    const tool = body.params?.name;
    if (tool === 'get_addresses') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            addresses: [{ id: 'addr_live_fail', addressLine: 'Main Gate', annotation: 'Campus' }],
          },
        },
      });
    }
    if (tool === 'search_restaurants') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            restaurants: [{ id: 'r_fail_1', name: 'Closed Soon Kitchen', availabilityStatus: 'OPEN' }],
          },
        },
      });
    }
    if (tool === 'get_restaurant_menu') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          structuredContent: {
            items: [{ id: 'm_fail_v', name: 'Paneer Bowl', price: 160, isVeg: true, inStock: true }],
          },
        },
      });
    }
    if (tool === 'update_food_cart') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          isError: true,
          content: [{ type: 'text', text: 'Restaurant temporarily closed' }],
        },
      });
    }
    return jsonResponse({ error: `unexpected tool: ${tool}` }, 500);
  };

  const res = await gemini.orchestrateConciergePlan({
    ...DEFAULT_PRESET,
    headcount: 60,
    campusDropPoint: 'addr_live_fail',
  });
  assert.equal(res.aiMode, 'gemini-live');
  assert.equal(res.foodCart.restaurants[0].stageStatus, 'error');
  assert.match(res.foodCart.restaurants[0].stageError, /Restaurant temporarily closed/i);
});
