import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.DATABASE_URL = '';
process.env.PGDATA = 'memory://';
const db = await import('../src/db.js');
const shop = await import('../src/shop.js');
const auth = await import('../src/auth.js');

test('search, confirm, order once, cancel', async () => {
  await db.migrate();
  await db.migrateShop();
  for (const t of ['restaurants', 'dishes'])
    await db.query(`insert into ${t} select * from jsonb_populate_recordset(null::${t}, $1::jsonb)`,
      [readFileSync(new URL(`../data/${t}.json`, import.meta.url), 'utf8')]);
  const profile = auth.Profile.parse({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
  const id = (await auth.createUser('a@b.co', 'password123', profile))!;
  const user = (await db.query('select * from users where id=$1', [id])).rows[0];

  const found = await shop.search(user, { maxPrice: 300, maxEtaMinutes: 30, minSpice: 3 });
  assert.ok(found.length > 0);
  assert.ok(found.every((d) => d.vegType === 'veg' && !d.allergens.includes('peanut') && d.price <= 300 && d.etaMinutes <= 30));

  await assert.rejects(shop.placeOrder(user, 'made-up'), /invalid_or_expired/);
  await shop.setCartItem(user, { dishId: found[0].dishId, quantity: 1 });
  const old = await shop.previewOrder(user);
  await shop.setCartItem(user, { dishId: found[0].dishId, quantity: 2 });
  await assert.rejects(shop.placeOrder(user, old.confirmationId), /cart_changed/);
  const fresh = await shop.previewOrder(user);
  const order = await shop.placeOrder(user, fresh.confirmationId);
  assert.equal(order.status, 'PLACED');
  await assert.rejects(shop.placeOrder(user, fresh.confirmationId), /invalid_or_expired/);
  assert.equal((await shop.cancelOrder(user, order.orderId)).status, 'CANCELLED');
  await db.close();
});
