import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSafety, isOpen } from '../src/safety.js';

const open = { is_open: true, open_hours: '10:00-23:00' };
const dish = (veg_type: string, allergens: string[] = [], jain_friendly = false) => ({ veg_type, allergens, jain_friendly });

test('blocks profile and chat allergens', () => {
  assert.deepEqual(checkSafety({ diet: 'veg', allergens: ['dairy'] }, dish('veg', ['dairy', 'peanut']), open, ['peanut']),
    ['allergen:dairy', 'allergen:peanut']);
});
test('enforces diets', () => {
  assert.ok(checkSafety({ diet: 'veg', allergens: [] }, dish('egg'), open).length);
  assert.ok(checkSafety({ diet: 'jain', allergens: [] }, dish('veg'), open).length);
  assert.equal(checkSafety({ diet: 'jain', allergens: [] }, dish('veg', [], true), open).length, 0);
  assert.ok(checkSafety({ diet: 'eggetarian', allergens: [] }, dish('nonveg'), open).length);
});
test('closed and overnight hours', () => {
  assert.equal(isOpen({ ...open, is_open: false }), false);
  const late = { is_open: true, open_hours: '18:00-02:00' };
  assert.equal(isOpen(late, new Date('2026-12-25T19:30:00Z'), true), true);  // 01:00 IST
  assert.equal(isOpen(late, new Date('2026-12-25T06:30:00Z'), true), false); // 12:00 IST
});
