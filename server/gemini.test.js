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

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

before(async () => {
  delete process.env.SWIGGY_FOOD_ACCESS_TOKEN;
  delete process.env.SWIGGY_IM_ACCESS_TOKEN;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
  gemini = await import('./gemini.js');
});

afterEach(() => {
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
