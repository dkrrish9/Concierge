import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRESET,
  ValidationError,
  buildInvoicePack,
  computePlan,
  formatSlot,
  parsePromptFallback,
  validateEventInput,
} from './planner.js';
import { INSTAMART_SKUS } from './catalog.js';

const PRESET_2_WORKSHOP = {
  eventType: 'Workshop',
  eventName: 'AI Product Design Workshop',
  headcount: 60,
  budgetPerHead: 180,
  vegPercent: 80,
  allergies: ['nuts'],
  targetTime: '13:30',
  campusDropPoint: 'addr_campus_seminar_hall',
};

const PRESET_3_FEST = {
  eventType: 'Fest Crew',
  eventName: 'Annual Cultural Fest Volunteer Lunch',
  headcount: 250,
  budgetPerHead: 160,
  vegPercent: 60,
  allergies: [],
  targetTime: '12:30',
  campusDropPoint: 'addr_campus_sac_lawn',
};

function assertGstSplitInvariants(result) {
  const { plan, foodCart, imCart, invoicePack } = result;
  assert.equal(plan.vegBoxes + plan.nonVegBoxes, plan.headcount);
  assert.equal(foodCart.vegBoxes + foodCart.nonVegBoxes, plan.headcount);
  assert.equal(foodCart.bill.total + imCart.bill.total, plan.grandTotal);
  assert.equal(plan.foodTotal + plan.instamartTotal, plan.grandTotal);
  assert.equal(foodCart.bill.cgst + foodCart.bill.sgst, foodCart.bill.gst);
  assert.equal(imCart.bill.cgst + imCart.bill.sgst, imCart.bill.gst);
  for (const r of foodCart.restaurants) {
    assert.equal(r.bill.cgst + r.bill.sgst, r.bill.gst);
  }
  const invoiceSum =
    invoicePack.foodInvoices.reduce((s, inv) => s + inv.total, 0) + invoicePack.imInvoice.total;
  assert.equal(invoiceSum, plan.grandTotal);
  assert.equal(invoicePack.grandTotal, plan.grandTotal);
}

test('Golden Preset 1 (Hackathon 150) matches Section 12 reference totals with 0 peanut warnings', () => {
  const result = computePlan(DEFAULT_PRESET);
  const { plan, foodCart, imCart, invoicePack } = result;

  assert.equal(plan.tier, 'standard');
  assert.equal(plan.includesSnackCrates, true);
  assert.equal(plan.headcount, 150);
  assert.equal(plan.vegBoxes, 105);
  assert.equal(plan.nonVegBoxes, 45);
  assert.equal(plan.budgetCap, 30000);
  assert.equal(plan.foodTotal, 21580);
  assert.equal(plan.instamartTotal, 6895);
  assert.equal(plan.grandTotal, 28475);
  assert.equal(invoicePack.totalGst, 1809);
  assert.equal(plan.buffer, 1525);
  assert.equal(plan.withinBudget, true);
  assert.equal(plan.overBudgetReason, null);
  assert.equal(plan.perHeadActual, 189.83);
  assert.equal(plan.utilizationPct, 94.92);
  assert.deepEqual(plan.schedule, {
    instamartSlot: '12:00 PM',
    foodSlot: '12:45 PM',
    mealBreak: '1:00 PM',
  });

  // Per-restaurant split: 53V+23NV (₹11,017) and 52V+22NV (₹10,563)
  assert.equal(foodCart.restaurants.length, 2);
  assert.equal(foodCart.restaurants[0].vegQty, 53);
  assert.equal(foodCart.restaurants[0].nonVegQty, 23);
  assert.equal(foodCart.restaurants[0].bill.total, 11017);
  assert.equal(foodCart.restaurants[1].vegQty, 52);
  assert.equal(foodCart.restaurants[1].nonVegQty, 22);
  assert.equal(foodCart.restaurants[1].bill.total, 10563);

  // CAT-01: Mirchi Ka Salan removed so peanut-free preset emits 0 warnings
  assert.deepEqual(plan.allergenWarnings, []);

  assert.equal(imCart.bill.total, 6895);
  assertGstSplitInvariants(result);
});

test('Golden Preset 2 (Workshop 60) matches Section 12 reference totals', () => {
  const result = computePlan(PRESET_2_WORKSHOP);
  const { plan, foodCart, imCart, invoicePack } = result;

  assert.equal(plan.tier, 'value');
  assert.equal(plan.includesSnackCrates, true);
  assert.equal(plan.vegBoxes, 48);
  assert.equal(plan.nonVegBoxes, 12);
  assert.equal(plan.budgetCap, 10800);
  assert.equal(plan.foodTotal, 5439);
  assert.equal(foodCart.restaurants.length, 1);
  assert.equal(foodCart.restaurants[0].bill.deliveryFee, 59);
  assert.equal(plan.instamartTotal, 3407);
  assert.equal(plan.grandTotal, 8846);
  assert.equal(invoicePack.totalGst, 639);
  assert.equal(plan.buffer, 1954);
  assert.equal(plan.perHeadActual, 147.43);
  assert.equal(plan.utilizationPct, 81.91);
  assert.deepEqual(plan.schedule, {
    instamartSlot: '12:30 PM',
    foodSlot: '1:15 PM',
    mealBreak: '1:30 PM',
  });
  for (const item of imCart.items) {
    assert.ok(item.unitsCovered >= 60, `${item.name} covers fewer than 60`);
  }
  assertGstSplitInvariants(result);
});

test('Golden Preset 3 (Fest Crew 250) matches Section 12 reference totals', () => {
  const result = computePlan(PRESET_3_FEST);
  const { plan, foodCart, invoicePack } = result;

  assert.equal(plan.tier, 'value');
  assert.equal(plan.includesSnackCrates, true);
  assert.equal(plan.vegBoxes, 150);
  assert.equal(plan.nonVegBoxes, 100);
  assert.equal(plan.budgetCap, 40000);
  assert.equal(plan.foodTotal, 23704);
  assert.equal(foodCart.restaurants.length, 2);
  assert.equal(foodCart.restaurants[0].vegQty, 75);
  assert.equal(foodCart.restaurants[0].nonVegQty, 50);
  assert.equal(foodCart.restaurants[0].bill.total, 11655);
  assert.equal(foodCart.restaurants[1].vegQty, 75);
  assert.equal(foodCart.restaurants[1].nonVegQty, 50);
  assert.equal(foodCart.restaurants[1].bill.total, 12049);
  assert.equal(plan.instamartTotal, 11440);
  assert.equal(plan.grandTotal, 35144);
  assert.equal(invoicePack.totalGst, 2420);
  assert.equal(plan.buffer, 4856);
  assert.equal(plan.perHeadActual, 140.58);
  assert.equal(plan.utilizationPct, 87.86);
  assert.deepEqual(plan.schedule, {
    instamartSlot: '11:30 AM',
    foodSlot: '12:15 PM',
    mealBreak: '12:30 PM',
  });
  assertGstSplitInvariants(result);
});

test('delivery-fee boundaries: 60 vs 61 (80% veg), 80 vs 81 (70% veg), and hc=30 IM ₹35 fee', () => {
  const v60 = computePlan({ ...PRESET_2_WORKSHOP, headcount: 60 });
  const v61 = computePlan({ ...PRESET_2_WORKSHOP, headcount: 61 });
  assert.equal(v60.plan.tier, 'value');
  assert.equal(v61.plan.tier, 'value');
  assert.equal(v60.foodCart.bill.deliveryFee, 59);
  assert.equal(v61.foodCart.bill.deliveryFee, 0);

  const v80 = computePlan({ ...DEFAULT_PRESET, headcount: 80, budgetPerHead: 125 });
  const v81 = computePlan({ ...DEFAULT_PRESET, headcount: 81, budgetPerHead: 125 });
  assert.equal(v80.foodCart.restaurants.length, 1);
  assert.equal(v80.foodCart.bill.deliveryFee, 0);
  assert.equal(v81.foodCart.restaurants.length, 2);
  assert.equal(v81.foodCart.bill.deliveryFee, 118);

  const floor30 = computePlan({ ...DEFAULT_PRESET, headcount: 30, budgetPerHead: 50, vegPercent: 0 });
  assert.equal(floor30.plan.tier, 'value');
  assert.equal(floor30.plan.includesSnackCrates, false);
  assert.equal(floor30.imCart.bill.deliveryFee, 35);
  assert.equal(floor30.plan.grandTotal, 4138);
  assert.equal(floor30.plan.withinBudget, false);
  assert.ok(floor30.plan.overBudgetReason?.includes('₹4,138'));

  const floor150 = computePlan({ ...DEFAULT_PRESET, headcount: 150, budgetPerHead: 50 });
  assert.equal(floor150.plan.tier, 'value');
  assert.equal(floor150.plan.includesSnackCrates, false);
  assert.equal(floor150.plan.foodTotal, 13951);
  assert.equal(floor150.plan.instamartTotal, 2594);
  assert.equal(floor150.plan.grandTotal, 16545);
  assert.equal(floor150.plan.buffer, -9045);

  const max300 = computePlan({ ...DEFAULT_PRESET, headcount: 300, budgetPerHead: 1000 });
  assert.equal(max300.plan.tier, 'premium');
  assert.equal(max300.plan.grandTotal, 73950);
  assertGstSplitInvariants(max300);
});

test('buildInvoicePack 5-arg transitions: Draft -> partial -> full -> SIMULATED_FALLBACK -> mixed', () => {
  const { plan, foodCart, imCart } = computePlan(DEFAULT_PRESET);
  const istFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
  const beforeDate = istFmt.format(new Date());

  // Draft
  const draft = buildInvoicePack(plan, foodCart, imCart, {}, { food: 'simulated', im: 'simulated' });
  const afterDate = istFmt.format(new Date());
  assert.ok(draft.date === beforeDate || draft.date === afterDate);
  assert.match(draft.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(draft.packMode, 'simulated');
  assert.equal(draft.anySimulated, true);
  assert.equal(draft.imInvoice.status, 'DRAFT');
  assert.equal(draft.imInvoice.approved, false);
  assert.equal(draft.imInvoice.hsnSac, '2201 / 2202 / 2106 / 4823 / 4419');
  assert.ok(draft.imInvoice.fssai);
  for (const inv of draft.foodInvoices) {
    assert.equal(inv.status, 'DRAFT');
    assert.equal(inv.approved, false);
    assert.ok(inv.fssai);
  }
  assert.match(draft.note, /Simulated reimbursement preview/i);
  assert.match(draft.note, /synthetic GSTINs/i);
  assert.match(draft.note, /not a valid GST tax invoice/i);

  // Partial approval (IM approved, Food still Draft)
  const partial = buildInvoicePack(
    plan,
    foodCart,
    imCart,
    { im: { approved: true, status: 'SIMULATED_CONFIRMED', mode: 'simulated', orderId: 'SWG-IM-1' } },
    { food: 'simulated', im: 'simulated' },
  );
  assert.equal(partial.imInvoice.approved, true);
  assert.equal(partial.imInvoice.status, 'SIMULATED_CONFIRMED');
  assert.equal(partial.imInvoice.orderId, 'SWG-IM-1');
  assert.equal(partial.foodInvoices[0].approved, false);
  assert.equal(partial.foodInvoices[0].status, 'DRAFT');

  // Full live approval
  const fullLive = buildInvoicePack(
    plan,
    foodCart,
    imCart,
    {
      food: {
        approved: true,
        status: 'ORDER_CONFIRMED',
        mode: 'live',
        orderIds: ['LIVE-F1', 'LIVE-F2'],
      },
      im: { approved: true, status: 'ORDER_CONFIRMED', mode: 'live', orderId: 'LIVE-I1' },
    },
    { food: 'live', im: 'live' },
  );
  assert.equal(fullLive.packMode, 'live');
  assert.equal(fullLive.anySimulated, false);
  assert.equal(fullLive.foodInvoices[0].orderId, 'LIVE-F1');
  assert.equal(fullLive.foodInvoices[1].orderId, 'LIVE-F2');
  assert.equal(fullLive.imInvoice.orderId, 'LIVE-I1');

  // SIMULATED_FALLBACK forces approved: false even if caller passes approved: true
  const fallback = buildInvoicePack(
    plan,
    foodCart,
    imCart,
    {
      food: { approved: true, status: 'SIMULATED_FALLBACK', mode: 'simulated-fallback' },
      im: { approved: true, status: 'SIMULATED_CONFIRMED', mode: 'simulated', orderId: 'SWG-IM-2' },
    },
    { food: 'simulated', im: 'simulated' },
  );
  assert.equal(fallback.packMode, 'simulated-fallback');
  assert.equal(fallback.anySimulated, true);
  for (const inv of fallback.foodInvoices) {
    assert.equal(inv.status, 'SIMULATED_FALLBACK');
    assert.equal(inv.approved, false);
  }

  // Mixed serverModes (live Food + simulated IM)
  const mixed = buildInvoicePack(plan, foodCart, imCart, {}, { food: 'live', im: 'simulated' });
  assert.equal(mixed.packMode, 'mixed');
  assert.equal(mixed.anySimulated, true);
  assert.equal(mixed.foodInvoices[0].mode, 'live');
  assert.equal(mixed.imInvoice.mode, 'simulated');

  // Dynamic HSN when fullIm: false (drops 2202 and 2106)
  const low = computePlan({ ...DEFAULT_PRESET, headcount: 150, budgetPerHead: 50 });
  assert.equal(low.invoicePack.imInvoice.hsnSac, '2201 / 4823 / 4419');
});

test('boundaries & strict input validation throw ValidationError (status 400)', () => {
  const assertBad = (raw, label) => {
    assert.throws(
      () => validateEventInput(raw),
      (err) => err instanceof ValidationError && err.status === 400,
      label,
    );
  };

  // Headcount bounds
  assertBad({ ...DEFAULT_PRESET, headcount: 29 }, 'hc 29');
  assert.equal(computePlan({ ...DEFAULT_PRESET, headcount: 30 }).plan.headcount, 30);
  assert.equal(computePlan({ ...DEFAULT_PRESET, headcount: 31 }).plan.headcount, 31);
  assert.equal(computePlan({ ...DEFAULT_PRESET, headcount: 80, budgetPerHead: 125 }).plan.restaurantCount, 1);
  assert.equal(computePlan({ ...DEFAULT_PRESET, headcount: 81, budgetPerHead: 125 }).plan.restaurantCount, 2);
  assert.equal(computePlan({ ...DEFAULT_PRESET, headcount: 300 }).plan.headcount, 300);
  assertBad({ ...DEFAULT_PRESET, headcount: 301 }, 'hc 301');

  // Budget per head bounds
  assertBad({ ...DEFAULT_PRESET, budgetPerHead: 49 }, 'bph 49');
  const minBudget = computePlan({ ...DEFAULT_PRESET, budgetPerHead: 50 });
  assert.equal(minBudget.plan.withinBudget, false);
  assert.ok(minBudget.plan.overBudgetReason);
  assert.equal(computePlan({ ...DEFAULT_PRESET, budgetPerHead: 125 }).plan.tier, 'value');
  assert.equal(computePlan({ ...DEFAULT_PRESET, budgetPerHead: 1000 }).plan.budgetPerHead, 1000);
  assertBad({ ...DEFAULT_PRESET, budgetPerHead: 1001 }, 'bph 1001');

  // Veg percent bounds
  assertBad({ ...DEFAULT_PRESET, vegPercent: -1 }, 'veg -1');
  const allNonVeg = computePlan({ ...DEFAULT_PRESET, vegPercent: 0 });
  assert.equal(allNonVeg.plan.vegBoxes, 0);
  assert.equal(allNonVeg.plan.nonVegBoxes, 150);
  const even = computePlan({ ...DEFAULT_PRESET, vegPercent: 50 });
  assert.equal(even.plan.vegBoxes, 75);
  assert.equal(even.plan.nonVegBoxes, 75);
  const allVeg = computePlan({ ...DEFAULT_PRESET, vegPercent: 100 });
  assert.equal(allVeg.plan.vegBoxes, 150);
  assert.equal(allVeg.plan.nonVegBoxes, 0);
  assertBad({ ...DEFAULT_PRESET, vegPercent: 101 }, 'veg 101');

  // Strict rejection of null, empty/whitespace strings, booleans, arrays, non-objects, unknown drop point
  for (const field of ['headcount', 'budgetPerHead', 'vegPercent']) {
    for (const bad of [null, '', '   ', true, false, {}]) {
      assertBad({ ...DEFAULT_PRESET, [field]: bad }, `${field}=${JSON.stringify(bad)}`);
    }
  }
  assertBad(null, 'null raw');
  assertBad([], 'array raw');
  assertBad('bad', 'string raw');
  assertBad({ ...DEFAULT_PRESET, campusDropPoint: 'addr_unknown' }, 'unknown drop point');
  assertBad({ ...DEFAULT_PRESET, campusDropPoint: 123 }, 'numeric drop point');
});

test('allergen warnings cover dairy, gluten, egg, soy, sesame, and imCart.items', () => {
  const valueAllergens = computePlan({
    ...DEFAULT_PRESET,
    budgetPerHead: 125,
    allergies: ['dairy', 'gluten', 'egg'],
  });
  assert.ok(valueAllergens.plan.allergenWarnings.some((w) => w.includes('contains') && w.includes('dairy')));
  assert.ok(valueAllergens.plan.allergenWarnings.some((w) => w.includes('gluten')));
  assert.ok(valueAllergens.plan.allergenWarnings.some((w) => w.includes('egg')));

  const premiumAllergens = computePlan({
    ...DEFAULT_PRESET,
    headcount: 300,
    budgetPerHead: 1000,
    allergies: ['soy', 'sesame'],
  });
  assert.ok(premiumAllergens.plan.allergenWarnings.some((w) => w.includes('soy')));
  assert.ok(premiumAllergens.plan.allergenWarnings.some((w) => w.includes('sesame')));

  // Verify imCart.items are checked too (restore catalog array immediately in finally)
  const originalAllergens = [...INSTAMART_SKUS[0].allergens];
  try {
    INSTAMART_SKUS[0].allergens.push('tree-nut');
    const imWarn = computePlan({ ...DEFAULT_PRESET, allergies: ['nuts'] });
    assert.ok(
      imWarn.plan.allergenWarnings.some(
        (w) => w.includes('Swiggy Instamart Pod') && w.includes('nuts'),
      ),
    );
  } finally {
    INSTAMART_SKUS[0].allergens.length = 0;
    INSTAMART_SKUS[0].allergens.push(...originalAllergens);
  }
});

test('midnight wrap, 12-hour AM/PM parsing, and invalid times', () => {
  const t0000 = computePlan({ ...DEFAULT_PRESET, targetTime: '00:00' });
  assert.equal(t0000.plan.schedule.mealBreak, '12:00 AM');
  assert.equal(t0000.plan.schedule.foodSlot, '11:45 PM (prev day)');
  assert.equal(t0000.foodCart.slot.dayOffset, -1);
  assert.equal(t0000.plan.schedule.instamartSlot, '11:00 PM (prev day)');
  assert.equal(t0000.imCart.slot.dayOffset, -1);

  const t0015 = computePlan({ ...DEFAULT_PRESET, targetTime: '00:15' });
  assert.equal(t0015.plan.schedule.foodSlot, '12:00 AM');
  assert.equal(t0015.foodCart.slot.dayOffset, 0);
  assert.equal(t0015.plan.schedule.instamartSlot, '11:15 PM (prev day)');
  assert.equal(t0015.imCart.slot.dayOffset, -1);

  const t0030 = computePlan({ ...DEFAULT_PRESET, targetTime: '00:30' });
  assert.equal(t0030.plan.schedule.foodSlot, '12:15 AM');
  assert.equal(t0030.plan.schedule.instamartSlot, '11:30 PM (prev day)');
  assert.equal(t0030.imCart.slot.dayOffset, -1);

  const t2359 = computePlan({ ...DEFAULT_PRESET, targetTime: '23:59' });
  assert.equal(t2359.plan.schedule.mealBreak, '11:59 PM');
  assert.equal(t2359.plan.schedule.foodSlot, '11:44 PM');
  assert.equal(t2359.plan.schedule.instamartSlot, '10:59 PM');
  assert.equal(t2359.imCart.slot.dayOffset, 0);

  assert.equal(validateEventInput({ ...DEFAULT_PRESET, targetTime: '1:30 PM' }).targetTime, '13:30');
  assert.equal(validateEventInput({ ...DEFAULT_PRESET, targetTime: '12:00 AM' }).targetTime, '00:00');
  assert.equal(validateEventInput({ ...DEFAULT_PRESET, targetTime: '12:00 PM' }).targetTime, '12:00');
  assert.equal(formatSlot(-60), '11:00 PM (prev day)');

  for (const badTime of ['24:00', '25:99', 'bad', '0:00 AM', '13:00 PM', 123]) {
    assert.throws(
      () => validateEventInput({ ...DEFAULT_PRESET, targetTime: badTime }),
      (err) => err instanceof ValidationError && err.status === 400,
      `badTime=${String(badTime)}`,
    );
  }
});

test('parsePromptFallback regression suite covers PLN-01 and PLN-02 cases', () => {
  assert.equal(parsePromptFallback('150 people ₹30,000 total').budgetPerHead, 200);
  assert.equal(parsePromptFallback('150 people ₹30000 total').budgetPerHead, 200);
  assert.equal(parsePromptFallback('100 people ₹20k total').budgetPerHead, 200);
  assert.equal(parsePromptFallback('30 people ₹1,800 total').budgetPerHead, 60);
  assert.equal(parsePromptFallback('100 people Rs. 15000 total').budgetPerHead, 150);
  assert.equal(parsePromptFallback('150 people ₹2000/head').budgetPerHead, 2000);

  assert.equal(parsePromptFallback('150-person hackathon').headcount, 150);
  assert.equal(parsePromptFallback('1000 people fest').headcount, 300);

  assert.deepEqual(parsePromptFallback('60 people nut-free').allergies, ['nuts']);
  assert.deepEqual(parsePromptFallback('60 people eggs-free').allergies, ['egg']);
  assert.deepEqual(parsePromptFallback('60 people peanuts-free').allergies, ['peanuts']);
  assert.deepEqual(parsePromptFallback('150 people no exclusions').allergies, []);

  const vegOnly = parsePromptFallback('60 people veg only');
  assert.equal(vegOnly.headcount, 60);
  assert.equal(vegOnly.vegPercent, 100);
  assert.deepEqual(vegOnly.allergies, []);

  assert.equal(parsePromptFallback('60 people all non-veg').vegPercent, 0);
  assert.equal(parsePromptFallback('60 people 70% non-veg').vegPercent, 30);
  assert.equal(parsePromptFallback('60 people 80:20 non-veg').vegPercent, 20);
  assert.equal(parsePromptFallback('60 people 70:30').vegPercent, 70);

  assert.equal(parsePromptFallback('at 100 main gate before 1:00 PM').targetTime, '13:00');
  assert.equal(parsePromptFallback('lunch at noon').targetTime, '12:00');
  assert.equal(parsePromptFallback('snacks by midnight').targetTime, '00:00');

  const tx = parsePromptFallback('100 people transaction fee ₹150');
  assert.notEqual(tx.campusDropPoint, 'addr_campus_sac_lawn');
});
