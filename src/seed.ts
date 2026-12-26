import { readFileSync } from 'node:fs';
import { migrate, query, close } from './db.js';

await migrate();
for (const table of ['restaurants', 'dishes']) {
  const json = readFileSync(new URL(`../data/${table}.json`, import.meta.url), 'utf8');
  await query(`insert into ${table} select * from jsonb_populate_recordset(null::${table}, $1::jsonb)
    on conflict (id) do nothing`, [json]);
  console.log(table, (await query(`select count(*) from ${table}`)).rows[0].count);
}
await close();
