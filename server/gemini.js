import { computePlan, parsePromptFallback } from './planner.js';
import { callMcpTool } from './mcp.js';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

export function getGeminiStatus() {
  return {
    configured: Boolean(process.env.GEMINI_API_KEY),
    model: GEMINI_MODEL,
  };
}

const TOOL_DECLARATIONS = [
  {
    name: 'swiggy_food_search',
    description:
      'Search nearby Swiggy Food restaurants and bulk meal menus via mcp.swiggy.com/food.',
    parameters: {
      type: 'OBJECT',
      properties: {
        addressId: { type: 'STRING' },
        query: { type: 'STRING' },
        tier: { type: 'STRING', enum: ['value', 'standard', 'premium'] },
      },
      required: ['addressId', 'query'],
    },
  },
  {
    name: 'swiggy_im_search',
    description:
      'Search Swiggy Instamart dark-store SKUs (drinks, snacks, eco disposables) via mcp.swiggy.com/im.',
    parameters: {
      type: 'OBJECT',
      properties: {
        addressId: { type: 'STRING' },
        query: { type: 'STRING' },
      },
      required: ['addressId', 'query'],
    },
  },
  {
    name: 'compute_deterministic_plan',
    description:
      'Compute exact veg/non-veg counts, budget cap, GST breakdown, restaurant split, and staggered slots in backend code. Always call this instead of doing arithmetic yourself.',
    parameters: {
      type: 'OBJECT',
      properties: {
        eventType: { type: 'STRING' },
        headcount: { type: 'INTEGER' },
        budgetPerHead: { type: 'INTEGER' },
        vegPercent: { type: 'INTEGER' },
        allergies: { type: 'ARRAY', items: { type: 'STRING' } },
        targetTime: { type: 'STRING' },
        campusDropPoint: { type: 'STRING' },
      },
      required: ['headcount', 'budgetPerHead', 'vegPercent'],
    },
  },
  {
    name: 'stage_dual_carts',
    description:
      'Stage the separate Food MCP cart (update_food_cart) and Instamart MCP cart (update_cart). Never merge them.',
    parameters: {
      type: 'OBJECT',
      properties: {
        confirmSeparateCarts: { type: 'BOOLEAN' },
      },
      required: ['confirmSeparateCarts'],
    },
  },
];

async function runDeterministicPipeline(input, trace) {
  const result = computePlan(input);
  const addressId = result.plan.input.campusDropPoint;

  await callMcpTool('food', 'get_addresses', {}, trace);
  await callMcpTool(
    'food',
    'search_restaurants',
    { addressId, query: 'bulk meal box biryani thali', tier: result.plan.tier },
    trace,
  );
  for (const r of result.foodCart.restaurants) {
    await callMcpTool('food', 'get_restaurant_menu', { restaurantId: r.restaurantId }, trace);
  }
  await callMcpTool('im', 'get_addresses', {}, trace);
  await callMcpTool(
    'im',
    'search_products',
    { addressId, query: 'water bottles juice snack crates plates cups cutlery' },
    trace,
  );
  await callMcpTool(
    'food',
    'update_food_cart',
    {
      restaurants: result.foodCart.restaurants.map((r) => ({
        restaurantId: r.restaurantId,
        items: r.items.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })),
      })),
      totalBoxes: result.foodCart.totalBoxes,
      billTotal: result.foodCart.bill.total,
      scheduledSlot: result.foodCart.slot.label,
    },
    trace,
  );
  await callMcpTool('food', 'fetch_food_coupons', { addressId }, trace);
  await callMcpTool(
    'im',
    'update_cart',
    {
      items: result.imCart.items.map((i) => ({
        spinId: i.spinId,
        skuId: i.skuId,
        quantity: i.quantity,
      })),
      billTotal: result.imCart.bill.total,
      scheduledSlot: result.imCart.slot.label,
    },
    trace,
  );

  return result;
}

export async function orchestrateConciergePlan(rawInput, { usePrompt = false } = {}) {
  const trace = [];
  const baseInput =
    usePrompt && rawInput.prompt ? parsePromptFallback(rawInput.prompt, rawInput) : rawInput;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const result = await runDeterministicPipeline(baseInput, trace);
    return {
      ...result,
      trace,
      aiMode: 'deterministic-fallback',
      aiModel: GEMINI_MODEL,
      aiMessage:
        `Planned ${result.plan.headcount} attendees (${result.plan.vegBoxes} veg / ${result.plan.nonVegBoxes} non-veg) in deterministic backend code. ` +
        `Staged Instamart (${result.plan.schedule.instamartSlot}) and ${result.plan.restaurantCount} Food partner(s) (${result.plan.schedule.foodSlot}) as separate MCP carts totaling ₹${result.plan.grandTotal.toLocaleString('en-IN')} vs ₹${result.plan.budgetCap.toLocaleString('en-IN')} cap. ` +
        `Add GEMINI_API_KEY to enable live Gemini function-calling.`,
    };
  }

  // Live Gemini tool-calling loop via native fetch (zero SDK bloat).
  try {
    const systemText =
      'You are Swiggy Campus Concierge AI copilot. Always use tools: search Food MCP, search Instamart MCP, call compute_deterministic_plan for ALL math (never compute prices or splits yourself), then call stage_dual_carts with confirmSeparateCarts=true. Finish with a concise 2-sentence summary referencing the staggered slots and separate MCP checkouts.';

    const contents = [
      {
        role: 'user',
        parts: [
          {
            text: JSON.stringify({
              prompt: baseInput.prompt || null,
              structured: {
                eventType: baseInput.eventType,
                headcount: baseInput.headcount,
                budgetPerHead: baseInput.budgetPerHead,
                vegPercent: baseInput.vegPercent,
                allergies: baseInput.allergies,
                targetTime: baseInput.targetTime,
                campusDropPoint: baseInput.campusDropPoint,
              },
            }),
          },
        ],
      },
    ];

    let computed = null;
    let staged = false;
    let finalText = '';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;

    for (let turn = 0; turn < 6; turn++) {
      const started = Date.now();
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
          generationConfig: { temperature: 0.1 },
        }),
      });
      if (!res.ok) {
        throw new Error(`Gemini API HTTP ${res.status}: ${await res.text()}`);
      }
      const data = await res.json();
      const modelContent = data.candidates?.[0]?.content;
      const parts = modelContent?.parts || [];
      contents.push(modelContent);

      const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall);
      if (!calls.length) {
        finalText = parts
          .filter((p) => p.text)
          .map((p) => p.text)
          .join(' ')
          .trim();
        break;
      }

      const responseParts = [];
      for (const call of calls) {
        let output;
        if (call.name === 'swiggy_food_search') {
          output = await callMcpTool('food', 'search_restaurants', call.args || {}, trace);
        } else if (call.name === 'swiggy_im_search') {
          output = await callMcpTool('im', 'search_products', call.args || {}, trace);
        } else if (call.name === 'compute_deterministic_plan') {
          computed = computePlan({ ...baseInput, ...(call.args || {}) });
          output = {
            vegBoxes: computed.plan.vegBoxes,
            nonVegBoxes: computed.plan.nonVegBoxes,
            tier: computed.plan.tier,
            restaurantCount: computed.plan.restaurantCount,
            foodTotal: computed.plan.foodTotal,
            instamartTotal: computed.plan.instamartTotal,
            grandTotal: computed.plan.grandTotal,
            budgetCap: computed.plan.budgetCap,
            schedule: computed.plan.schedule,
          };
        } else if (call.name === 'stage_dual_carts') {
          if (!computed) computed = computePlan(baseInput);
          for (const r of computed.foodCart.restaurants) {
            await callMcpTool('food', 'get_restaurant_menu', { restaurantId: r.restaurantId }, trace);
          }
          await callMcpTool(
            'food',
            'update_food_cart',
            {
              restaurants: computed.foodCart.restaurants.map((r) => ({
                restaurantId: r.restaurantId,
                items: r.items.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })),
              })),
              totalBoxes: computed.foodCart.totalBoxes,
              billTotal: computed.foodCart.bill.total,
              scheduledSlot: computed.foodCart.slot.label,
            },
            trace,
          );
          await callMcpTool(
            'im',
            'update_cart',
            {
              items: computed.imCart.items.map((i) => ({
                spinId: i.spinId,
                skuId: i.skuId,
                quantity: i.quantity,
              })),
              billTotal: computed.imCart.bill.total,
              scheduledSlot: computed.imCart.slot.label,
            },
            trace,
          );
          staged = true;
          output = { stagedSeparateCarts: true, foodTotal: computed.plan.foodTotal, instamartTotal: computed.plan.instamartTotal };
        } else {
          output = { error: `Unknown tool: ${call.name}` };
        }

        trace.push({
          id: `gemini-${trace.length + 1}`,
          server: 'gemini',
          endpoint: `generativelanguage.googleapis.com/${GEMINI_MODEL}`,
          mode: 'live',
          method: 'functionCall',
          tool: call.name,
          request: call.args || {},
          response: output,
          durationMs: Math.max(12, Date.now() - started),
          timestamp: new Date().toISOString(),
        });
        responseParts.push({ functionResponse: { name: call.name, response: output } });
      }
      contents.push({ role: 'user', parts: responseParts });
    }

    if (!computed || !staged) {
      const fallback = await runDeterministicPipeline(computed ? computed.plan.input : baseInput, trace);
      computed = fallback;
    }

    return {
      ...computed,
      trace,
      aiMode: 'gemini-live',
      aiModel: GEMINI_MODEL,
      aiMessage:
        finalText ||
        `Gemini orchestrated Food & Instamart MCP tool calls and delegated all arithmetic to deterministic backend code. Total: ₹${computed.plan.grandTotal.toLocaleString('en-IN')} / ₹${computed.plan.budgetCap.toLocaleString('en-IN')}.`,
    };
  } catch (err) {
    const result = await runDeterministicPipeline(baseInput, trace);
    return {
      ...result,
      trace,
      aiMode: 'deterministic-fallback',
      aiModel: GEMINI_MODEL,
      aiError: err.message,
      aiMessage: `Gemini call failed (${err.message.slice(0, 120)}); fell back to deterministic orchestration so your plan stayed accurate.`,
    };
  }
}
