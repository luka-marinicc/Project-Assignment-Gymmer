import assert from 'node:assert/strict';
import test from 'node:test';

import { getManualFoodErrors, getQuantityError, parseDecimal } from './food-input.ts';

test('reads decimals with a dot or a comma', () => {
  assert.equal(parseDecimal(' 12.5 '), 12.5);
  assert.equal(parseDecimal('12,5'), 12.5);
  assert.equal(parseDecimal(',5'), 0.5);
  assert.equal(parseDecimal('0'), 0);
  for (const text of ['', ' ', '.', '-1', '1.2.3', '1e3', '0x10', '12g']) {
    assert.ok(Number.isNaN(parseDecimal(text)), text);
  }
});

test('accepts only quantities above zero', () => {
  assert.equal(getQuantityError('0,5'), null);
  for (const text of ['', '0', '0.0', '-5', 'abc']) assert.ok(getQuantityError(text), text);
});

test('reports each invalid field of a manual food', () => {
  const food = {
    name: 'Soup',
    brand: '',
    calories_per_100g: '50',
    protein_g_per_100g: '0',
    carbs_g_per_100g: '1,5',
    fat_g_per_100g: '2',
  };
  assert.deepEqual(getManualFoodErrors(food), {});
  const errors = getManualFoodErrors({
    ...food,
    name: ' ',
    calories_per_100g: '',
    fat_g_per_100g: '-1',
  });
  assert.deepEqual(Object.keys(errors), ['name', 'calories_per_100g', 'fat_g_per_100g']);
});
