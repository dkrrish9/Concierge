import { CAMPUS_ADDRESSES, FOOD_RESTAURANTS, INSTAMART_DARK_STORE, INSTAMART_SKUS } from './catalog.js';

export const DEFAULT_PRESET = {
  eventType: 'Hackathon',
  eventName: 'Campus CodeSprint Hackathon',
  headcount: 150,
  budgetPerHead: 200,
  vegPercent: 70,
  allergies: ['peanuts'],
  targetTime: '13:00',
  campusDropPoint: CAMPUS_ADDRESSES[0].addressId,
  prompt:
    'Organising a 150-person hackathon at Main Auditorium before 1:00 PM. ₹200/head cap (₹30,000 total), 70:30 veg to non-veg split, peanut-free, include drinks, snack crates, and eco disposables.',
};

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const roundRupee = (n) => Math.round(n);

function parseMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return 13 * 60;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return 13 * 60;
  return h * 60 + min;
}

export function formatSlot(totalMinutes) {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function validateEventInput(raw = {}) {
  const headcount = Number(raw.headcount ?? DEFAULT_PRESET.headcount);
  const budgetPerHead = Number(raw.budgetPerHead ?? DEFAULT_PRESET.budgetPerHead);
  const vegPercent = Number(raw.vegPercent ?? DEFAULT_PRESET.vegPercent);

  if (!Number.isFinite(headcount) || headcount < 30 || headcount > 300) {
    throw new Error('Headcount must be between 30 and 300 people.');
  }
  if (!Number.isFinite(budgetPerHead) || budgetPerHead < 50 || budgetPerHead > 1000) {
    throw new Error('Budget per head must be between ₹50 and ₹1,000.');
  }
  if (!Number.isFinite(vegPercent) || vegPercent < 0 || vegPercent > 100) {
    throw new Error('Veg percentage must be between 0% and 100%.');
  }

  const targetMinutes = parseMinutes(raw.targetTime || DEFAULT_PRESET.targetTime);
  const address =
    CAMPUS_ADDRESSES.find(
      (a) => a.addressId === raw.campusDropPoint || a.label === raw.campusDropPoint,
    ) || CAMPUS_ADDRESSES[0];

  const allergies = Array.isArray(raw.allergies)
    ? raw.allergies.map((a) => String(a).trim().toLowerCase()).filter(Boolean)
    : typeof raw.allergies === 'string'
      ? raw.allergies
          .split(',')
          .map((a) => a.trim().toLowerCase())
          .filter(Boolean)
      : [];

  return {
    eventType: String(raw.eventType || DEFAULT_PRESET.eventType).slice(0, 40),
    eventName: String(raw.eventName || `${raw.eventType || 'Campus'} Event`).slice(0, 80),
    headcount: Math.round(headcount),
    budgetPerHead: Math.round(budgetPerHead),
    vegPercent: Math.round(vegPercent),
    allergies: [...new Set(allergies)].slice(0, 8),
    targetTime: `${String(Math.floor(targetMinutes / 60)).padStart(2, '0')}:${String(targetMinutes % 60).padStart(2, '0')}`,
    targetMinutes,
    campusDropPoint: address.addressId,
    address,
    prompt: typeof raw.prompt === 'string' ? raw.prompt.trim().slice(0, 600) : '',
  };
}

// Regex fallback parser when GEMINI_API_KEY is absent so natural-language prompts still work live.
export function parsePromptFallback(prompt, baseInput = DEFAULT_PRESET) {
  const out = { ...baseInput };
  if (!prompt || typeof prompt !== 'string') return out;
  const text = prompt.toLowerCase();

  const hc = text.match(/\b(\d{2,3})\s*(?:people|ppl|persons|person|students|attendees|pax|heads|folks)\b/);
  if (hc) out.headcount = Math.min(300, Math.max(30, Number(hc[1])));

  const budget = text.match(/(?:₹|rs\.?|inr)\s*(\d{2,4})\s*(?:\/\s*head|per\s*head|per\s*person|pp|each)?/i);
  if (budget) {
    const val = Number(budget[1]);
    if (text.includes('total') && val >= 2000 && out.headcount) {
      out.budgetPerHead = Math.round(val / out.headcount);
    } else if (val >= 50 && val <= 1000) {
      out.budgetPerHead = val;
    }
  }

  const ratio = text.match(/\b(\d{1,3})\s*[:/]\s*(\d{1,3})\s*(?:veg|v\b)/);
  const vegPct = text.match(/\b(\d{1,3})\s*%\s*veg\b/);
  if (ratio && Number(ratio[1]) + Number(ratio[2]) === 100) {
    out.vegPercent = Number(ratio[1]);
  } else if (vegPct) {
    out.vegPercent = Math.min(100, Math.max(0, Number(vegPct[1])));
  } else if (/\b(?:all|100%|pure)\s*veg\b/.test(text)) {
    out.vegPercent = 100;
  }

  if (text.includes('hackathon')) out.eventType = 'Hackathon';
  else if (text.includes('workshop')) out.eventType = 'Workshop';
  else if (text.includes('fest')) out.eventType = 'Fest Crew';
  else if (text.includes('club')) out.eventType = 'Club Meet';

  const time = text.match(/(?:before|by|at)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (time) {
    let h = Number(time[1]);
    const m = Number(time[2] || 0);
    const mer = (time[3] || '').toLowerCase();
    if (mer === 'pm' && h < 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
    if (h >= 0 && h <= 23 && m <= 59) {
      out.targetTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  if (text.includes('sac')) out.campusDropPoint = 'addr_campus_sac_lawn';
  else if (text.includes('seminar') || text.includes('cs block')) out.campusDropPoint = 'addr_campus_seminar_hall';
  else if (text.includes('sports') || text.includes('pavilion')) out.campusDropPoint = 'addr_campus_sports_pavilion';
  else if (text.includes('auditorium') || text.includes('audi')) out.campusDropPoint = 'addr_campus_main_audi';

  const foundAllergies = [];
  for (const allergen of ['peanuts', 'peanut', 'nuts', 'dairy', 'gluten', 'soy', 'sesame', 'egg']) {
    if (new RegExp(`(?:no|without|free)\\s+(?:of\\s+)?${allergen}|${allergen}[- ]free`).test(text)) {
      foundAllergies.push(allergen === 'peanut' ? 'peanuts' : allergen);
    }
  }
  if (foundAllergies.length) out.allergies = [...new Set(foundAllergies)];

  out.prompt = prompt;
  return out;
}

function buildInstamartCart(headcount, includeAllExtras = true) {
  const activeSkus = includeAllExtras
    ? INSTAMART_SKUS
    : INSTAMART_SKUS.filter((s) =>
        ['spin_water_bisleri_48', 'spin_plates_areca_50', 'spin_cups_paper_100', 'spin_cutlery_eco_100'].includes(
          s.spinId,
        ),
      );

  const items = activeSkus.map((sku) => {
    const qty = Math.ceil(headcount / sku.packSize);
    const lineSubtotal = round2(qty * sku.price);
    const gstAmount = round2(lineSubtotal * sku.gstRate);
    return {
      spinId: sku.spinId,
      skuId: sku.skuId,
      name: sku.name,
      category: sku.category,
      packSize: sku.packSize,
      unitLabel: sku.unitLabel,
      quantity: qty,
      unitsCovered: qty * sku.packSize,
      unitPrice: sku.price,
      hsn: sku.hsn,
      gstRate: sku.gstRate,
      lineSubtotal,
      gstAmount,
      lineTotal: round2(lineSubtotal + gstAmount),
    };
  });

  const subtotal = round2(items.reduce((s, i) => s + i.lineSubtotal, 0));
  const gst = roundRupee(items.reduce((s, i) => s + i.gstAmount, 0));
  const handlingFee = INSTAMART_DARK_STORE.handlingFee;
  const deliveryFee = subtotal >= 999 ? 0 : 35;
  const total = roundRupee(subtotal + gst + handlingFee + deliveryFee);

  return {
    server: 'im',
    endpoint: 'mcp.swiggy.com/im',
    store: INSTAMART_DARK_STORE,
    items,
    bill: {
      subtotal: roundRupee(subtotal),
      gst,
      cgst: round2(gst / 2),
      sgst: round2(gst / 2),
      handlingFee,
      deliveryFee,
      total,
    },
    totalItemsCount: items.reduce((s, i) => s + i.quantity, 0),
  };
}

function buildRestaurantSplit(vegBoxes, nonVegBoxes, tier) {
  const pool = FOOD_RESTAURANTS.filter((r) => r.tier === tier && r.availabilityStatus === 'OPEN');
  const totalBoxes = vegBoxes + nonVegBoxes;
  const useTwo = totalBoxes > 80 && pool.length >= 2;
  const chosen = useTwo ? [pool[0], pool[1]] : [pool[0]];

  // Balanced integer split ensuring sum strictly equals vegBoxes and nonVegBoxes.
  const allocations = useTwo
    ? [
        {
          restaurant: chosen[0],
          vegQty: Math.ceil(vegBoxes / 2),
          nonVegQty: Math.ceil(nonVegBoxes / 2),
        },
        {
          restaurant: chosen[1],
          vegQty: Math.floor(vegBoxes / 2),
          nonVegQty: Math.floor(nonVegBoxes / 2),
        },
      ]
    : [
        {
          restaurant: chosen[0],
          vegQty: vegBoxes,
          nonVegQty: nonVegBoxes,
        },
      ];

  const orders = allocations
    .filter((a) => a.vegQty + a.nonVegQty > 0)
    .map(({ restaurant, vegQty, nonVegQty }) => {
      const boxCount = vegQty + nonVegQty;
      const items = [];
      if (vegQty > 0) {
        items.push({
          ...restaurant.vegBox,
          quantity: vegQty,
          lineSubtotal: round2(vegQty * restaurant.vegBox.price),
        });
      }
      if (nonVegQty > 0) {
        items.push({
          ...restaurant.nonVegBox,
          quantity: nonVegQty,
          lineSubtotal: round2(nonVegQty * restaurant.nonVegBox.price),
        });
      }
      const subtotal = round2(items.reduce((s, i) => s + i.lineSubtotal, 0));
      const packaging = round2(boxCount * restaurant.packagingPerBox);
      const deliveryFee = subtotal >= 5000 ? 0 : 59;
      const gst = roundRupee((subtotal + packaging) * restaurant.gstRate);
      const total = roundRupee(subtotal + packaging + deliveryFee + gst);

      return {
        restaurantId: restaurant.restaurantId,
        name: restaurant.name,
        cuisine: restaurant.cuisine,
        distanceKm: restaurant.distanceKm,
        rating: restaurant.rating,
        tier: restaurant.tier,
        gstin: restaurant.gstin,
        fssai: restaurant.fssai,
        hsnSac: restaurant.hsnSac,
        gstRate: restaurant.gstRate,
        vegQty,
        nonVegQty,
        boxCount,
        items,
        bill: {
          subtotal: roundRupee(subtotal),
          packaging: roundRupee(packaging),
          deliveryFee,
          gst,
          cgst: round2(gst / 2),
          sgst: round2(gst / 2),
          total,
        },
      };
    });

  const bill = orders.reduce(
    (acc, o) => ({
      subtotal: acc.subtotal + o.bill.subtotal,
      packaging: acc.packaging + o.bill.packaging,
      deliveryFee: acc.deliveryFee + o.bill.deliveryFee,
      gst: acc.gst + o.bill.gst,
      cgst: round2(acc.cgst + o.bill.cgst),
      sgst: round2(acc.sgst + o.bill.sgst),
      total: acc.total + o.bill.total,
    }),
    { subtotal: 0, packaging: 0, deliveryFee: 0, gst: 0, cgst: 0, sgst: 0, total: 0 },
  );

  return {
    server: 'food',
    endpoint: 'mcp.swiggy.com/food',
    restaurants: orders,
    bill,
    totalBoxes: orders.reduce((s, o) => s + o.boxCount, 0),
    vegBoxes: orders.reduce((s, o) => s + o.vegQty, 0),
    nonVegBoxes: orders.reduce((s, o) => s + o.nonVegQty, 0),
  };
}

export function computePlan(rawInput = {}) {
  const input = validateEventInput(rawInput);
  const totalCap = input.headcount * input.budgetPerHead;
  const vegBoxes = Math.round((input.headcount * input.vegPercent) / 100);
  const nonVegBoxes = input.headcount - vegBoxes;

  // Deterministic tier selection from highest quality that fits inside the total cap.
  const candidates = [
    { tier: 'premium', fullIm: true },
    { tier: 'standard', fullIm: true },
    { tier: 'value', fullIm: true },
    { tier: 'value', fullIm: false },
  ];

  let picked = null;
  for (const c of candidates) {
    const foodCart = buildRestaurantSplit(vegBoxes, nonVegBoxes, c.tier);
    const imCart = buildInstamartCart(input.headcount, c.fullIm);
    const grandTotal = foodCart.bill.total + imCart.bill.total;
    if (grandTotal <= totalCap || c === candidates[candidates.length - 1]) {
      picked = { ...c, foodCart, imCart, grandTotal };
      break;
    }
  }

  const instamartSlotMinutes = input.targetMinutes - 60;
  const foodSlotMinutes = input.targetMinutes - 15;
  const buffer = totalCap - picked.grandTotal;
  const perHeadActual = round2(picked.grandTotal / input.headcount);

  const foodCart = {
    ...picked.foodCart,
    slot: {
      label: formatSlot(foodSlotMinutes),
      offsetLabel: '~15 min before meal break',
      targetLabel: formatSlot(input.targetMinutes),
    },
    dropPoint: input.address,
  };

  const imCart = {
    ...picked.imCart,
    slot: {
      label: formatSlot(instamartSlotMinutes),
      offsetLabel: '~60 min early (setup & chill)',
      targetLabel: formatSlot(input.targetMinutes),
    },
    dropPoint: input.address,
  };

  // Allergen safety flags computed deterministically against restaurant item metadata.
  const allergenWarnings = [];
  for (const r of foodCart.restaurants) {
    for (const item of r.items) {
      const hit = input.allergies.filter(
        (a) =>
          item.allergens?.includes(a) ||
          (a === 'nuts' && item.allergens?.some((x) => x.includes('nut'))),
      );
      if (hit.length) {
        allergenWarnings.push(`${r.name}: ${item.name} contains ${hit.join(', ')}`);
      }
    }
  }

  const plan = {
    input,
    tier: picked.tier,
    includesSnackCrates: picked.fullIm,
    headcount: input.headcount,
    vegBoxes,
    nonVegBoxes,
    budgetCap: totalCap,
    budgetPerHead: input.budgetPerHead,
    foodTotal: foodCart.bill.total,
    instamartTotal: imCart.bill.total,
    grandTotal: picked.grandTotal,
    buffer,
    withinBudget: buffer >= 0,
    perHeadActual,
    utilizationPct: round2((picked.grandTotal / totalCap) * 100),
    restaurantCount: foodCart.restaurants.length,
    schedule: {
      instamartSlot: formatSlot(instamartSlotMinutes),
      foodSlot: formatSlot(foodSlotMinutes),
      mealBreak: formatSlot(input.targetMinutes),
    },
    allergenWarnings,
    computedBy: 'deterministic-backend-code',
  };

  return {
    plan,
    foodCart,
    imCart,
    invoicePack: buildInvoicePack(plan, foodCart, imCart),
  };
}

export function buildInvoicePack(plan, foodCart, imCart, approvals = {}) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const foodInvoices = foodCart.restaurants.map((r, idx) => ({
    invoiceNo: `SWG-FOOD-${dateStr.replaceAll('-', '')}-${idx + 1}`,
    issuedBy: `${r.name} (via Swiggy Food)`,
    gstin: r.gstin,
    fssai: r.fssai,
    hsnSac: r.hsnSac,
    category: 'Restaurant Meal Boxes (5% GST)',
    taxableValue: r.bill.subtotal + r.bill.packaging,
    cgst: r.bill.cgst,
    sgst: r.bill.sgst,
    gstTotal: r.bill.gst,
    deliveryFee: r.bill.deliveryFee,
    total: r.bill.total,
    status: approvals.food?.approved ? 'Approved' : 'Draft — Pending Organiser Approval',
    orderId: approvals.food?.orderIds?.[idx] || null,
  }));

  const imInvoice = {
    invoiceNo: `SWG-IM-${dateStr.replaceAll('-', '')}-1`,
    issuedBy: `${imCart.store.name} (Swiggy Instamart)`,
    gstin: imCart.store.gstin,
    hsnSac: '2201 / 2202 / 2106 / 4823',
    category: 'Beverages, Snacks & Disposables (12%–18% GST)',
    taxableValue: imCart.bill.subtotal,
    cgst: imCart.bill.cgst,
    sgst: imCart.bill.sgst,
    gstTotal: imCart.bill.gst,
    handlingFee: imCart.bill.handlingFee,
    deliveryFee: imCart.bill.deliveryFee,
    total: imCart.bill.total,
    status: approvals.im?.approved ? 'Approved' : 'Draft — Pending Organiser Approval',
    orderId: approvals.im?.orderId || null,
  };

  const totalGst = roundRupee(
    foodInvoices.reduce((s, inv) => s + inv.gstTotal, 0) + imInvoice.gstTotal,
  );
  const grandTotal = foodInvoices.reduce((s, inv) => s + inv.total, 0) + imInvoice.total;

  return {
    packId: `SCC-${dateStr.replaceAll('-', '')}-${plan.headcount}`,
    eventName: plan.input.eventName,
    eventType: plan.input.eventType,
    date: dateStr,
    dropPoint: plan.input.address.label,
    budgetCap: plan.budgetCap,
    grandTotal,
    varianceFromBudget: plan.budgetCap - grandTotal,
    perHeadActual: round2(grandTotal / plan.headcount),
    totalGst,
    foodInvoices,
    imInvoice,
    note: 'Two separate Swiggy-issued tax invoice streams (Food MCP + Instamart MCP), collated into one reimbursement pack for college accounts.',
  };
}
