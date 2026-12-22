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

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.status = 400;
  }
}

// PLN-05: Instamart line-item GST uses round2 while invoice GST and grand totals use whole-rupee roundRupee.
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const roundRupee = (n) => Math.round(n);

function parseMinutes(input) {
  if (typeof input !== 'string') {
    throw new ValidationError('Target time must be a valid time string (HH:MM or H:MM AM/PM).');
  }
  const m = /^(\d{1,2}):(\d{2})(?:\s*(am|pm))?$/i.exec(input.trim());
  if (!m) {
    throw new ValidationError(`Invalid target time "${input}". Use 24-hour HH:MM or H:MM AM/PM.`);
  }
  let h = Number(m[1]);
  const min = Number(m[2]);
  const mer = m[3]?.toLowerCase();
  if (mer) {
    if (h < 1 || h > 12 || min < 0 || min > 59) {
      throw new ValidationError(`Invalid target time "${input}".`);
    }
    if (mer === 'pm' && h < 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
  } else if (h < 0 || h > 23 || min < 0 || min > 59) {
    throw new ValidationError(`Invalid target time "${input}".`);
  }
  return h * 60 + min;
}

export function formatSlot(totalMinutes) {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  const label = `${h12}:${String(m).padStart(2, '0')} ${period}`;
  return totalMinutes < 0 ? `${label} (prev day)` : label;
}

function parseStrictNumber(value, defaultValue, fieldLabel) {
  if (value === undefined) return defaultValue;
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'object' ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    throw new ValidationError(`${fieldLabel} must be a valid number.`);
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new ValidationError(`${fieldLabel} must be a valid number.`);
  }
  return num;
}

export function validateEventInput(raw = {}, options = {}) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('Event input must be a JSON object.');
  }

  const headcount = parseStrictNumber(raw.headcount, DEFAULT_PRESET.headcount, 'Headcount');
  const budgetPerHead = parseStrictNumber(
    raw.budgetPerHead,
    DEFAULT_PRESET.budgetPerHead,
    'Budget per head',
  );
  const vegPercent = parseStrictNumber(raw.vegPercent, DEFAULT_PRESET.vegPercent, 'Veg percentage');

  if (headcount < 30 || headcount > 300) {
    throw new ValidationError('Headcount must be between 30 and 300 people.');
  }
  if (budgetPerHead < 50 || budgetPerHead > 1000) {
    throw new ValidationError('Budget per head must be between ₹50 and ₹1,000.');
  }
  if (vegPercent < 0 || vegPercent > 100) {
    throw new ValidationError('Veg percentage must be between 0% and 100%.');
  }

  const targetMinutes = parseMinutes(
    raw.targetTime === undefined ? DEFAULT_PRESET.targetTime : raw.targetTime,
  );

  const pool =
    Array.isArray(options?.addresses) && options.addresses.length > 0
      ? options.addresses
      : CAMPUS_ADDRESSES;
  let address = pool[0];
  if (raw.campusDropPoint !== undefined) {
    if (typeof raw.campusDropPoint !== 'string') {
      throw new ValidationError('Campus drop point must be a valid address ID.');
    }
    const trimmed = raw.campusDropPoint.trim();
    if (trimmed) {
      const matched =
        pool.find((a) => a.addressId === trimmed || a.label === trimmed) ||
        CAMPUS_ADDRESSES.find((a) => a.addressId === trimmed || a.label === trimmed);
      if (!matched) {
        throw new ValidationError(`Unknown campus drop point: ${trimmed}.`);
      }
      address = matched;
    }
  }

  const normalizeAllergy = (a) => {
    const t = a.trim().toLowerCase();
    if (!t) return '';
    if (t === 'eggs') return 'egg';
    if (t === 'peanut') return 'peanuts';
    if (/^(?:tree[\s-]*)?nuts?$/.test(t)) return 'nuts';
    return t;
  };
  const allergies = Array.isArray(raw.allergies)
    ? raw.allergies.filter((a) => typeof a === 'string').map(normalizeAllergy).filter(Boolean)
    : typeof raw.allergies === 'string'
      ? raw.allergies.split(',').map(normalizeAllergy).filter(Boolean)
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

  const hc = text.match(
    /\b(\d{1,3}(?:,\d{3})+|\d{2,4})[\s-]*(?:people|ppl|persons?|students?|attendees?|pax|heads?|folks)\b/,
  );
  if (hc) out.headcount = Math.min(300, Math.max(30, Number(hc[1].replaceAll(',', ''))));

  // Prefer explicit per-head currency values over total budgets; support commas and "k" suffix.
  const currencyMatches = [
    ...text.matchAll(
      /(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b)?\s*(\/\s*(?:head|person)|per\s*(?:head|person)|pp\b|each\b|total\b)?/gi,
    ),
  ];
  if (currencyMatches.length) {
    const parsedAmounts = currencyMatches.map((m) => {
      const rawVal = Number(m[1].replaceAll(',', ''));
      const hasK = Boolean(m[2]);
      const val = hasK ? rawVal * 1000 : rawVal;
      const suffix = (m[3] || '').toLowerCase();
      const isPerHead = /^\/\s*(?:head|person)$|^per\s*(?:head|person)$|^pp$|^each$/.test(suffix);
      const isExplicitTotal = suffix === 'total';
      const isTotal =
        isExplicitTotal ||
        (!isPerHead && (hasK ? val >= 1500 : val > 1000 && (/\btotal\b/.test(text) || /,/.test(m[1]))));
      return { val, isPerHead, isExplicitTotal, isTotal };
    });

    const perHeadMatch = parsedAmounts.find((m) => m.isPerHead);
    const totalMatch =
      parsedAmounts.find((m) => m.isExplicitTotal) || parsedAmounts.find((m) => m.isTotal);
    const fallbackMatch = parsedAmounts.find((m) => m.val >= 50 && m.val <= 1000);
    if (perHeadMatch) {
      out.budgetPerHead = Math.round(perHeadMatch.val);
    } else if (totalMatch) {
      out.budgetPerHead = Math.round(totalMatch.val / (Number(out.headcount) || DEFAULT_PRESET.headcount));
    } else if (fallbackMatch) {
      out.budgetPerHead = Math.round(fallbackMatch.val);
    }
  }

  let mentionsDiet = false;
  const nonVegRatio = text.match(/\b(\d{1,3})\s*[:/]\s*(\d{1,3})\s*(?:non[-\s]?veg|nv)\b/);
  const vegRatio = text.match(/\b(\d{1,3})\s*[:/]\s*(\d{1,3})\s*(?:veg|v)\b/);
  const nonVegPct = text.match(/\b(\d{1,3})\s*%\s*non[-\s]?veg\b/);
  const vegPct = text.match(/\b(\d{1,3})\s*%\s*veg\b/);
  const bareRatio = [...text.matchAll(/\b(\d{1,3})\s*[:/]\s*(\d{1,3})\b/g)].find(
    (m) => Number(m[1]) + Number(m[2]) === 100,
  );
  if (/\b(?:all|100%|pure|only)[\s-]*non[-\s]?veg\b|\bnon[-\s]?veg[\s-]*only\b/.test(text)) {
    out.vegPercent = 0;
    mentionsDiet = true;
  } else if (/\b(?:all|100%|pure|only)[\s-]*veg\b|\bveg[\s-]*only\b/.test(text)) {
    out.vegPercent = 100;
    mentionsDiet = true;
  } else if (nonVegRatio && Number(nonVegRatio[1]) + Number(nonVegRatio[2]) === 100) {
    out.vegPercent = Number(nonVegRatio[2]);
    mentionsDiet = true;
  } else if (vegRatio && Number(vegRatio[1]) + Number(vegRatio[2]) === 100) {
    out.vegPercent = Number(vegRatio[1]);
    mentionsDiet = true;
  } else if (nonVegPct) {
    out.vegPercent = 100 - Math.min(100, Math.max(0, Number(nonVegPct[1])));
    mentionsDiet = true;
  } else if (vegPct) {
    out.vegPercent = Math.min(100, Math.max(0, Number(vegPct[1])));
    mentionsDiet = true;
  } else if (bareRatio) {
    out.vegPercent = Number(bareRatio[1]);
    mentionsDiet = true;
  }

  const prevEventType = out.eventType;
  if (text.includes('hackathon')) out.eventType = 'Hackathon';
  else if (text.includes('workshop')) out.eventType = 'Workshop';
  else if (text.includes('fest')) out.eventType = 'Fest Crew';
  else if (text.includes('club')) out.eventType = 'Club Meet';
  if (out.eventType !== prevEventType) {
    out.eventName = `Campus ${out.eventType}`;
  }

  const timeMatches = [
    ...text.matchAll(/\b(?:before|by|at)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/gi),
  ];
  const explicitTime =
    timeMatches.find((m) => Boolean(m[2] || m[3])) ||
    text.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)\b/i);
  const bareTime =
    !explicitTime &&
    timeMatches.find((m) => {
      const h = Number(m[1]);
      const after = text.slice(m.index + m[0].length);
      return (
        h >= 0 &&
        h <= 23 &&
        !/^\s*(?:main|gate|table|chair|people|ppl|person|pax|box|block|room|hall|floor)\b/i.test(
          after,
        )
      );
    });
  if (explicitTime) {
    let h = Number(explicitTime[1]);
    const m = Number(explicitTime[2] || 0);
    const mer = (explicitTime[3] || '').toLowerCase();
    if (mer === 'pm' && h < 12) h += 12;
    if (mer === 'am' && h === 12) h = 0;
    if (h >= 0 && h <= 23 && m <= 59) {
      out.targetTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  } else if (/\bnoon\b/.test(text)) {
    out.targetTime = '12:00';
  } else if (/\bmidnight\b/.test(text)) {
    out.targetTime = '00:00';
  } else if (bareTime) {
    const h = Number(bareTime[1]);
    out.targetTime = `${String(h).padStart(2, '0')}:00`;
  }

  if (/\bsac\b/.test(text)) out.campusDropPoint = 'addr_campus_sac_lawn';
  else if (text.includes('seminar') || text.includes('cs block')) out.campusDropPoint = 'addr_campus_seminar_hall';
  else if (text.includes('sports') || text.includes('pavilion')) out.campusDropPoint = 'addr_campus_sports_pavilion';
  else if (text.includes('auditorium') || text.includes('audi')) out.campusDropPoint = 'addr_campus_main_audi';

  // Mask peanuts before matching nuts so "peanut-free" does not double-emit "nuts".
  const noAllergies =
    /\b(?:no|zero|without)\s+(?:allergies|exclusions|dietary\s+(?:restrictions|exclusions))\b|\bno\s+allergens?\b|\b(?:allergen|allergy)[\s-]*free\b/.test(
      text,
    );
  const allergyText = text.replace(/\bpeanuts?\b/g, 'peanuttoken');
  const foundAllergies = [];
  const allergyRules = [
    ['peanuts', 'peanuttoken'],
    ['nuts', 'nuts?'],
    ['dairy', 'dairy'],
    ['gluten', 'gluten'],
    ['soy', 'soy'],
    ['sesame', 'sesame'],
    ['egg', 'eggs?'],
  ];
  for (const [canonical, tokenPattern] of allergyRules) {
    const matchRe = new RegExp(
      `(?:\\bno|\\bwithout|\\bfree\\s+of)\\s+(?:any\\s+)?\\b${tokenPattern}\\b|\\b${tokenPattern}\\b[\\s-]*free\\b`,
    );
    if (matchRe.test(allergyText)) foundAllergies.push(canonical);
  }
  if (noAllergies) {
    out.allergies = [];
  } else if (foundAllergies.length) {
    out.allergies = [...new Set(foundAllergies)];
  } else if (mentionsDiet || baseInput === DEFAULT_PRESET) {
    out.allergies = [];
  } else {
    out.allergies = Array.isArray(baseInput.allergies) ? [...baseInput.allergies] : [];
  }

  out.prompt = prompt;
  return out;
}

function buildInstamartCart(headcount, includeAllExtras = true, { liveSkus = null, liveStore = null } = {}) {
  const hasLive = Array.isArray(liveSkus) && liveSkus.length > 0;
  const activeSkus = hasLive
    ? liveSkus
    : includeAllExtras
      ? INSTAMART_SKUS
      : INSTAMART_SKUS.filter((s) =>
          ['spin_water_bisleri_48', 'spin_plates_areca_50', 'spin_cups_paper_100', 'spin_cutlery_eco_100'].includes(
            s.spinId,
          ),
        );

  const items = activeSkus.map((sku) => {
    const packSize = Math.max(1, Number(sku.packSize || 1));
    const qty = Math.ceil(headcount / packSize);
    const liveCartQuantity = hasLive ? Math.max(1, Math.min(qty, Number(sku.maxQty || 10))) : qty;
    const gstRate = sku.gstRate ?? 0.12;
    const lineSubtotal = round2(qty * sku.price);
    const gstAmount = round2(lineSubtotal * gstRate);
    return {
      spinId: sku.spinId,
      skuId: sku.skuId,
      name: sku.name,
      category: sku.category,
      packSize,
      unitLabel: sku.unitLabel || 'pack',
      quantity: qty,
      liveCartQuantity,
      unitsCovered: qty * packSize,
      unitPrice: sku.price,
      hsn: sku.hsn || '2106',
      gstRate,
      allergens: Array.isArray(sku.allergens) ? [...sku.allergens] : [],
      lineSubtotal,
      gstAmount,
      lineTotal: round2(lineSubtotal + gstAmount),
      isLive: Boolean(hasLive),
    };
  });

  const subtotal = round2(items.reduce((s, i) => s + i.lineSubtotal, 0));
  const gst = roundRupee(items.reduce((s, i) => s + i.gstAmount, 0));
  const store = hasLive
    ? liveStore || {
        ...INSTAMART_DARK_STORE,
        storeId: 'im_live',
        name: 'Swiggy Instamart (Live)',
        gstin: 'Live Swiggy Instamart',
        fssai: '',
      }
    : INSTAMART_DARK_STORE;
  const handlingFee = store.handlingFee ?? INSTAMART_DARK_STORE.handlingFee;
  const deliveryFee = subtotal >= 999 ? 0 : 35;
  const total = roundRupee(subtotal + gst + handlingFee + deliveryFee);

  return {
    server: 'im',
    endpoint: 'mcp.swiggy.com/im',
    dataSource: hasLive ? 'live' : 'simulated',
    store,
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

function buildRestaurantSplit(vegBoxes, nonVegBoxes, tier, { liveRestaurants = null } = {}) {
  const hasLive = Array.isArray(liveRestaurants) && liveRestaurants.length > 0;
  const pool = hasLive
    ? liveRestaurants.filter((r) => r.availabilityStatus === 'OPEN')
    : FOOD_RESTAURANTS.filter((r) => r.tier === tier && r.availabilityStatus === 'OPEN');
  const effectivePool = pool.length ? pool : hasLive ? liveRestaurants : [];
  if (!effectivePool.length) {
    throw new ValidationError(`No open restaurants available for tier "${tier}".`);
  }
  const totalBoxes = vegBoxes + nonVegBoxes;
  // PLN-05: Delivery fee waiver (≥ ₹5,000) applies per kitchen, creating a cliff on value tier at 80 → 81 boxes.
  const useTwo = totalBoxes > 80 && effectivePool.length >= 2;
  const chosen = useTwo ? [effectivePool[0], effectivePool[1]] : [effectivePool[0]];

  // PLN-05: ceil/ceil on chosen[0] intentionally preserved to match Preset 1 (53V+23NV / 52V+22NV) in DEMO_AND_FACTS.md & Slide 3.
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

  for (const alloc of allocations) {
    const boxCount = alloc.vegQty + alloc.nonVegQty;
    if (
      !hasLive &&
      alloc.restaurant.maxBoxesPerSlot &&
      boxCount > alloc.restaurant.maxBoxesPerSlot
    ) {
      throw new ValidationError(
        `${alloc.restaurant.name} exceeds slot capacity (${boxCount} > ${alloc.restaurant.maxBoxesPerSlot} boxes).`,
      );
    }
  }

  const orders = allocations
    .filter((a) => a.vegQty + a.nonVegQty > 0)
    .map(({ restaurant, vegQty, nonVegQty }) => {
      const boxCount = vegQty + nonVegQty;
      const items = [];
      if (vegQty > 0 && nonVegQty > 0 && restaurant.vegBox.menuItemId === restaurant.nonVegBox.menuItemId) {
        items.push({
          ...restaurant.vegBox,
          quantity: boxCount,
          lineSubtotal: round2(boxCount * restaurant.vegBox.price),
        });
      } else {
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
      }
      const subtotal = round2(items.reduce((s, i) => s + i.lineSubtotal, 0));
      const packagingPerBox = restaurant.packagingPerBox ?? 0;
      const gstRate = restaurant.gstRate ?? 0.05;
      const hsnSac = restaurant.hsnSac || '996331';
      const packaging = round2(boxCount * packagingPerBox);
      const deliveryFee = subtotal >= 5000 ? 0 : 59;
      const gst = roundRupee((subtotal + packaging) * gstRate);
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
        hsnSac,
        gstRate,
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
    dataSource: hasLive ? 'live' : 'simulated',
    restaurants: orders,
    bill,
    totalBoxes: orders.reduce((s, o) => s + o.boxCount, 0),
    vegBoxes: orders.reduce((s, o) => s + o.vegQty, 0),
    nonVegBoxes: orders.reduce((s, o) => s + o.nonVegQty, 0),
  };
}

export function computePlan(rawInput = {}, options = {}) {
  const input = validateEventInput(rawInput, { addresses: options.addresses });
  const totalCap = input.headcount * input.budgetPerHead;
  const vegBoxes = Math.round((input.headcount * input.vegPercent) / 100);
  const nonVegBoxes = input.headcount - vegBoxes;
  const hasLiveFood = Array.isArray(options.liveRestaurants) && options.liveRestaurants.length > 0;
  const hasLiveIm = Array.isArray(options.liveSkus) && options.liveSkus.length > 0;

  // Deterministic tier selection from highest quality that fits inside the total cap.
  const candidates = hasLiveFood
    ? [{ tier: 'live', fullIm: true }]
    : [
        { tier: 'premium', fullIm: true },
        { tier: 'standard', fullIm: true },
        { tier: 'value', fullIm: true },
        { tier: 'value', fullIm: false },
      ];

  let picked = null;
  for (const c of candidates) {
    const foodCart = buildRestaurantSplit(vegBoxes, nonVegBoxes, c.tier, {
      liveRestaurants: hasLiveFood ? options.liveRestaurants : null,
    });
    const imCart = buildInstamartCart(input.headcount, c.fullIm, {
      liveSkus: hasLiveIm ? options.liveSkus : null,
      liveStore: options.liveStore || null,
    });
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
      dayOffset: Math.floor(foodSlotMinutes / 1440),
    },
    dropPoint: input.address,
  };

  const imCart = {
    ...picked.imCart,
    slot: {
      label: formatSlot(instamartSlotMinutes),
      offsetLabel: '~60 min early (setup & chill)',
      targetLabel: formatSlot(input.targetMinutes),
      dayOffset: Math.floor(instamartSlotMinutes / 1440),
    },
    dropPoint: input.address,
  };

  // Allergen safety flags computed deterministically against Food and Instamart item metadata.
  const allergenWarnings = [];
  const checkAllergens = (sourceName, items) => {
    for (const item of items) {
      const itemAllergens = Array.isArray(item.allergens)
        ? item.allergens.map((x) => String(x).toLowerCase())
        : [];
      const hit = input.allergies.filter(
        (a) =>
          itemAllergens.includes(a) ||
          (a === 'nuts' && itemAllergens.some((x) => x.includes('nut'))),
      );
      if (hit.length) {
        allergenWarnings.push(`${sourceName}: ${item.name} contains ${hit.join(', ')}`);
      }
    }
  };
  for (const r of foodCart.restaurants) {
    checkAllergens(r.name, r.items);
  }
  checkAllergens(imCart.store.name, imCart.items);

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
    overBudgetReason:
      buffer < 0
        ? `Lowest viable tier (${picked.tier}, ${picked.fullIm ? 'full essentials' : 'water + disposables only'}) totals ₹${picked.grandTotal.toLocaleString('en-IN')}, exceeding the ₹${totalCap.toLocaleString('en-IN')} cap by ₹${Math.abs(buffer).toLocaleString('en-IN')}.`
        : null,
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

function resolveInvoiceState(approval, fallbackMode) {
  const mode = approval?.mode || fallbackMode || 'simulated';
  if (approval?.status === 'SIMULATED_FALLBACK' || mode === 'simulated-fallback') {
    return { mode: 'simulated-fallback', status: 'SIMULATED_FALLBACK', approved: false };
  }
  if (approval?.status) {
    return { mode, status: approval.status, approved: approval.approved === true };
  }
  if (approval?.approved === true) {
    return { mode, status: 'APPROVED', approved: true };
  }
  return { mode, status: 'DRAFT', approved: false };
}

export function buildInvoicePack(plan, foodCart, imCart, approvals = {}, serverModes = {}) {
  const dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
    new Date(),
  );
  const foodDiscoveryFailed =
    foodCart.stageStatus === 'error' ||
    (foodCart.restaurants?.length > 0 && foodCart.restaurants.every((r) => r.stageStatus === 'error'));
  const imDiscoveryFailed = imCart.stageStatus === 'error';
  const effectiveFoodMode =
    foodDiscoveryFailed && serverModes.food === 'live'
      ? 'simulated-fallback'
      : serverModes.food || (foodCart.dataSource === 'live' ? 'live' : 'simulated');
  const effectiveImMode =
    imDiscoveryFailed && serverModes.im === 'live'
      ? 'simulated-fallback'
      : serverModes.im || (imCart.dataSource === 'live' ? 'live' : 'simulated');
  const imState = resolveInvoiceState(approvals.im, effectiveImMode);

  const foodInvoices = foodCart.restaurants.map((r, idx) => {
    const kApproval = approvals.foodKitchens?.[idx] || approvals.food;
    const foodState = resolveInvoiceState(kApproval, effectiveFoodMode);
    return {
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
      mode: foodState.mode,
      status: foodState.status,
      approved: foodState.approved,
      orderId:
        approvals.foodKitchens?.[idx]?.orderIds?.[0] || approvals.food?.orderIds?.[idx] || null,
    };
  });

  const imHsnSac = [...new Set(imCart.items.map((i) => i.hsn).filter(Boolean))].join(' / ');
  const imGstRates = [...new Set(imCart.items.map((i) => Math.round((i.gstRate ?? 0.12) * 100)))].sort(
    (a, b) => a - b,
  );
  const imGstLabel = imGstRates.map((r) => `${r}%`).join(' / ');
  const imCategories = [...new Set(imCart.items.map((i) => i.category))];
  const imCategoryPrefix =
    imCategories.length <= 1
      ? imCategories.join('')
      : `${imCategories.slice(0, -1).join(', ')} & ${imCategories[imCategories.length - 1]}`;

  const imInvoice = {
    invoiceNo: `SWG-IM-${dateStr.replaceAll('-', '')}-1`,
    issuedBy: `${imCart.store.name} (Swiggy Instamart)`,
    gstin: imCart.store.gstin,
    ...(imCart.store.fssai ? { fssai: imCart.store.fssai } : {}),
    hsnSac: imHsnSac,
    gstRateLabel: imGstLabel,
    category: `${imCategoryPrefix} (${imGstLabel} GST)`,
    taxableValue: imCart.bill.subtotal,
    cgst: imCart.bill.cgst,
    sgst: imCart.bill.sgst,
    gstTotal: imCart.bill.gst,
    handlingFee: imCart.bill.handlingFee,
    deliveryFee: imCart.bill.deliveryFee,
    total: imCart.bill.total,
    mode: imState.mode,
    status: imState.status,
    approved: imState.approved,
    orderId: approvals.im?.orderId || null,
  };

  const allModes = [...foodInvoices.map((i) => i.mode), imInvoice.mode];
  const anySimulated = allModes.some((m) => m !== 'live');
  const packMode = !anySimulated
    ? 'live'
    : allModes.every((m) => m !== 'live')
      ? allModes.includes('simulated-fallback')
        ? 'simulated-fallback'
        : 'simulated'
      : 'mixed';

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
    packMode,
    anySimulated,
    foodInvoices,
    imInvoice,
    note: 'Simulated reimbursement preview — synthetic GSTINs & invoice numbers, not a valid GST tax invoice issued by Swiggy. Separate Food MCP and Instamart MCP streams are collated for college accounts.',
  };
}
