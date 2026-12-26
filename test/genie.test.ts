import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

process.env.DATABASE_URL = '';
process.env.PGDATA = 'memory://';
const db = await import('../src/db.js');
const { app } = await import('../src/app.js');

test('Genie orders only after the user says yes (fake LLM)', async () => {
  await db.migrate();
  await db.migrateShop();
  for (const t of ['restaurants', 'dishes'])
    await db.query(`insert into ${t} select * from jsonb_populate_recordset(null::${t}, $1::jsonb)`,
      [readFileSync(new URL(`../data/${t}.json`, import.meta.url), 'utf8')]);
  let turn = 0, dishId = '';
  const fake = createServer((_q, res) => {
    const steps = [['add_to_cart', { dishId, quantity: 1 }], ['preview_order', {}], ['place_order', {}]] as const;
    const step = steps[turn++];
    const delta = step ? { tool_calls: [{ id: `c${turn}`, function: { name: step[0], arguments: JSON.stringify(step[1]) } }] }
      : { content: 'Reply yes to confirm.' };
    res.end(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`);
  }).listen(0);
  process.env.LLM_BASE_URL = `http://127.0.0.1:${(fake.address() as any).port}`;
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const post = (path: string, body: object, token = '') => fetch(base + path, { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const { token } = (await (await post('/api/eval/token', { diet: 'veg', city: 'Pune' })).json()) as any;
  dishId = ((await (await fetch(`${base}/api/search?limit=1`, { headers: { authorization: `Bearer ${token}` } })).json()) as any)[0].dishId;

  const first = await (await post('/api/chat', { message: 'order one' }, token)).text();
  assert.match(first, /"awaitingYes":true/);
  assert.equal((await db.query('select * from orders')).rows.length, 0); // model tried place_order and could not
  const second = await (await post('/api/chat', { message: 'yes' }, token)).text();
  assert.match(second, /Order placed/);
  assert.equal((await db.query('select * from orders')).rows.length, 1);
  server.close(); fake.close(); await db.close();
});
