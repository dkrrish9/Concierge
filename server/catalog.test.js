import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMPUS_ADDRESSES,
  FOOD_RESTAURANTS,
  INSTAMART_DARK_STORE,
  INSTAMART_SKUS,
} from './catalog.js';

const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function hasValidGstinCheckDigit(gstin) {
  if (typeof gstin !== 'string' || !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    return false;
  }
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const val = GSTIN_CHARSET.indexOf(gstin[i]);
    if (val === -1) return false;
    const factor = i % 2 === 0 ? 1 : 2;
    const product = val * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }
  const checkIndex = (36 - (sum % 36)) % 36;
  return gstin[14] === GSTIN_CHARSET[checkIndex];
}

test('catalog IDs and synthetic GSTINs are globally unique', () => {
  const restIds = FOOD_RESTAURANTS.map((r) => r.restaurantId);
  assert.equal(new Set(restIds).size, FOOD_RESTAURANTS.length);

  const menuIds = FOOD_RESTAURANTS.flatMap((r) => [r.vegBox.menuItemId, r.nonVegBox.menuItemId]);
  assert.equal(new Set(menuIds).size, menuIds.length);

  const spinIds = INSTAMART_SKUS.map((s) => s.spinId);
  const skuIds = INSTAMART_SKUS.map((s) => s.skuId);
  assert.equal(new Set(spinIds).size, INSTAMART_SKUS.length);
  assert.equal(new Set(skuIds).size, INSTAMART_SKUS.length);

  const addrIds = CAMPUS_ADDRESSES.map((a) => a.addressId);
  assert.equal(new Set(addrIds).size, CAMPUS_ADDRESSES.length);

  const gstins = [...FOOD_RESTAURANTS.map((r) => r.gstin), INSTAMART_DARK_STORE.gstin];
  assert.equal(gstins.length, 7);
  assert.equal(new Set(gstins).size, 7);
});

test('all 7 synthetic GSTINs pass mod-36 check digit and synthetic FSSAI is present', () => {
  const entities = [...FOOD_RESTAURANTS, INSTAMART_DARK_STORE];
  for (const entity of entities) {
    assert.ok(
      hasValidGstinCheckDigit(entity.gstin),
      `${entity.name} has invalid GSTIN check digit: ${entity.gstin}`,
    );
    assert.match(entity.fssai, /^\d{14}$/, `${entity.name} must have a 14-digit synthetic FSSAI`);
  }
});

test('menu items and SKUs satisfy dietary metadata, CAT-01, CAT-04, and CAT-05 invariants', () => {
  for (const r of FOOD_RESTAURANTS) {
    assert.equal(r.vegBox.isVeg, true, `${r.vegBox.menuItemId} must be veg`);
    assert.equal(r.nonVegBox.isVeg, false, `${r.nonVegBox.menuItemId} must be non-veg`);
    assert.ok(Array.isArray(r.vegBox.allergens));
    assert.ok(Array.isArray(r.nonVegBox.allergens));
  }
  for (const s of INSTAMART_SKUS) {
    assert.ok(Array.isArray(s.allergens));
  }

  // CAT-01: mi_srk_veg_01 no longer serves peanut/sesame Mirchi Ka Salan
  const srkVeg = FOOD_RESTAURANTS.find((r) => r.restaurantId === 'rest_spice_route_03').vegBox;
  assert.equal(srkVeg.menuItemId, 'mi_srk_veg_01');
  assert.doesNotMatch(`${srkVeg.name} ${srkVeg.description}`, /mirchi\s+ka\s+salan/i);
  assert.ok(!srkVeg.allergens.includes('peanuts'));
  assert.ok(!srkVeg.allergens.includes('sesame'));

  // CAT-04: sku_paperboat_200_30 relabeled to 150 ml
  const fruitDrink = INSTAMART_SKUS.find((s) => s.skuId === 'sku_paperboat_200_30');
  assert.ok(fruitDrink);
  assert.match(fruitDrink.name, /150 ml/i);
  assert.doesNotMatch(fruitDrink.name, /200 ml/i);

  // CAT-05: clarified allergen descriptions
  const dcb = FOOD_RESTAURANTS.find((r) => r.restaurantId === 'rest_craft_bento_05');
  assert.match(dcb.vegBox.description, /eggless/i);
  assert.match(dcb.nonVegBox.description, /eggless/i);
  const bme = FOOD_RESTAURANTS.find((r) => r.restaurantId === 'rest_bowl_millet_04');
  assert.match(bme.nonVegBox.description, /cashew-free/i);
  const snackCrate = INSTAMART_SKUS.find((s) => s.skuId === 'sku_snack_crate_25');
  assert.match(snackCrate.description, /plain salted/i);
});

test('capacity and stock support max 300-person event across OPEN kitchens', () => {
  for (const r of FOOD_RESTAURANTS) {
    assert.equal(r.availabilityStatus, 'OPEN', `${r.name} must be OPEN`);
    assert.ok(
      r.maxBoxesPerSlot >= Math.ceil(300 / 2),
      `${r.name} maxBoxesPerSlot (${r.maxBoxesPerSlot}) < 150`,
    );
  }
  for (const s of INSTAMART_SKUS) {
    const needed = Math.ceil(300 / s.packSize);
    assert.ok(s.stock >= needed, `${s.skuId} stock (${s.stock}) < ${needed}`);
  }
});
