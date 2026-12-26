import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_URL = '';
process.env.PGDATA = 'memory://';
const { limitsIn } = await import('../src/genie.js');

test('reads price and time limits from the message', () => {
  assert.deepEqual(limitsIn('spicy under ₹300 that arrives in 30 minutes'), { maxPrice: 300, maxEtaMinutes: 30 });
  assert.deepEqual(limitsIn('kuch teekha 250 ke andar'), { maxPrice: 250 });
  assert.deepEqual(limitsIn('under 30 minutes'), { maxEtaMinutes: 30 });
  assert.deepEqual(limitsIn('make it two'), {});
});
