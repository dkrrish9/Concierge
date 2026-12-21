import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PRESET, computePlan, parsePromptFallback } from './planner.js';

test('150-person hackathon preset matches Slide 3 math and stays under ₹30,000 cap', () => {
  const { plan, foodCart, imCart, invoicePack } = computePlan(DEFAULT_PRESET);

  assert.equal(plan.headcount, 150);
  assert.equal(plan.vegBoxes, 105);
  assert.equal(plan.nonVegBoxes, 45);
  assert.equal(foodCart.vegBoxes + foodCart.nonVegBoxes, 150);
  assert.equal(foodCart.restaurants.length, 2);
  assert.equal(plan.budgetCap, 30000);
  assert.equal(plan.schedule.instamartSlot, '12:00 PM');
  assert.equal(plan.schedule.foodSlot, '12:45 PM');
  assert.equal(plan.schedule.mealBreak, '1:00 PM');
  assert.ok(plan.withinBudget, `expected ${plan.grandTotal} <= ${plan.budgetCap}`);

  // Invoice pack totals match cart bills exactly
  const invoiceSum =
    invoicePack.foodInvoices.reduce((s, inv) => s + inv.total, 0) + invoicePack.imInvoice.total;
  assert.equal(invoiceSum, plan.grandTotal);
  assert.equal(foodCart.bill.total + imCart.bill.total, plan.grandTotal);
});

test('small event (<=80 people) routes to 1 restaurant and scales packs up via ceil', () => {
  const { plan, foodCart, imCart } = computePlan({
    ...DEFAULT_PRESET,
    headcount: 60,
    budgetPerHead: 180,
    vegPercent: 80,
  });

  assert.equal(plan.vegBoxes, 48);
  assert.equal(plan.nonVegBoxes, 12);
  assert.equal(foodCart.restaurants.length, 1);
  for (const item of imCart.items) {
    assert.ok(item.unitsCovered >= 60, `${item.name} covers fewer than 60`);
  }
});

test('tight budget downgrades cleanly to value tier', () => {
  const { plan } = computePlan({ ...DEFAULT_PRESET, budgetPerHead: 125 });
  assert.equal(plan.tier, 'value');
});

test('prompt fallback parser extracts headcount, budget, ratio, time, allergies', () => {
  const parsed = parsePromptFallback(
    'Workshop for 80 people at CS Block before 2:30 PM, ₹175/head, 75:25 veg, peanut-free',
  );
  assert.equal(parsed.headcount, 80);
  assert.equal(parsed.budgetPerHead, 175);
  assert.equal(parsed.vegPercent, 75);
  assert.equal(parsed.targetTime, '14:30');
  assert.equal(parsed.campusDropPoint, 'addr_campus_seminar_hall');
  assert.ok(parsed.allergies.includes('peanuts'));
});

test('rejects invalid headcount bounds', () => {
  assert.throws(() => computePlan({ ...DEFAULT_PRESET, headcount: 10 }));
  assert.throws(() => computePlan({ ...DEFAULT_PRESET, headcount: 500 }));
});
