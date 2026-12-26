import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

process.env.DATABASE_URL = '';
process.env.PGDATA = 'memory://';
const db = await import('../src/db.js');
const { app } = await import('../src/app.js');

test('order through MCP with a test token', async () => {
  await db.migrate();
  await db.migrateShop();
  for (const t of ['restaurants', 'dishes'])
    await db.query(`insert into ${t} select * from jsonb_populate_recordset(null::${t}, $1::jsonb)`,
      [readFileSync(new URL(`../data/${t}.json`, import.meta.url), 'utf8')]);
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as any).port}`;
  const res = await fetch(`${base}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Pune', budget: 500 }) });
  const { token } = (await res.json()) as any;
  assert.equal((await fetch(`${base}/mcp`, { method: 'POST' })).status, 401);

  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`),
    { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  assert.equal((await client.listTools()).tools.length, 8);
  const call = async (name: string, args: object = {}) => (await client.callTool({ name, arguments: args as any })) as any;

  const dish = (await call('search_restaurants', { maxPrice: 300 })).structuredContent.results[0];
  assert.ok((await call('get_menu', { restaurantId: dish.restaurantId })).structuredContent.dishes.length);
  await call('add_to_cart', { dishId: dish.dishId, quantity: 1 });
  assert.equal((await call('view_cart')).structuredContent.total, dish.price);
  assert.equal((await call('place_order', { confirmationId: 'fake' })).isError, true);
  const { confirmationId } = (await call('preview_order')).structuredContent;
  const order = (await call('place_order', { confirmationId })).structuredContent;
  assert.equal(order.status, 'PLACED');
  assert.equal((await call('track_order', { orderId: order.orderId })).structuredContent.status, 'PLACED');
  assert.equal((await call('cancel_order', { orderId: order.orderId })).structuredContent.status, 'CANCELLED');
  await client.close();
  server.close();
  await db.close();
});
