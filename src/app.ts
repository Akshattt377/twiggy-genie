import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { query } from './db.js';
import { mcpHandler } from './mcp.js';
import { chatHandler } from './genie.js';
import * as shop from './shop.js';
import { Credentials, Profile, createUser, issueToken, login, requireUser } from './auth.js';

export const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));

app.post('/api/signup', async (req, res) => {
  const { email, password } = Credentials.parse(req.body);
  const id = await createUser(email, password, Profile.parse(req.body));
  if (!id) return void res.status(409).json({ error: 'email_taken' });
  res.status(201).json({ token: await issueToken(id) });
});
app.post('/api/login', async (req, res) => {
  const { email, password } = Credentials.parse(req.body);
  const id = await login(email, password);
  if (!id) return void res.status(401).json({ error: 'wrong_credentials' });
  res.json({ token: await issueToken(id) });
});
// Contract used by the judges' automated tests: a fresh user every call.
app.post('/api/eval/token', async (req, res) => {
  const profile = Profile.parse(req.body);
  const id = (await createUser(`eval-${randomUUID()}@test.local`, randomUUID(), profile))!;
  res.json({ token: await issueToken(id) });
});
app.get('/api/profile', requireUser, (_req, res) => void res.json(res.locals.user));
app.put('/api/profile', requireUser, async (req, res) => {
  const u = res.locals.user;
  const p = Profile.parse({ ...u, ...req.body });
  await query('update users set diet=$2,allergens=$3,city=$4,address=$5,lat=$6,lng=$7,budget=$8 where id=$1',
    [u.id, p.diet, JSON.stringify(p.allergens), p.city, p.address, p.lat, p.lng, p.budget]);
  res.json({ ok: true });
});

const Num = z.coerce.number().optional();
const Query = z.object({ maxPrice: Num, minRating: Num, maxEtaMinutes: Num, minSpice: Num, maxSpice: Num, limit: Num,
  vegOnly: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  avoidAllergens: z.string().transform((v) => v.split(',')).optional() }).passthrough();
app.get('/api/search', requireUser, async (req, res) => void res.json(await shop.search(res.locals.user, Query.parse(req.query))));
app.get('/api/restaurants/:id/menu', requireUser, async (req, res) => void res.json(await shop.menu(res.locals.user, String(req.params.id))));
app.get('/api/cart', requireUser, async (_req, res) => void res.json(await shop.viewCart(res.locals.user)));
app.post('/api/cart', requireUser, async (req, res) => void res.json(await shop.setCartItem(res.locals.user, req.body)));
app.post('/api/orders/preview', requireUser, async (_req, res) => void res.json(await shop.previewOrder(res.locals.user)));
app.post('/api/orders', requireUser, async (req, res) => {
  const b = z.object({ confirmationId: z.string(), confirmLargeOrder: z.boolean().optional() }).parse(req.body);
  res.status(201).json(await shop.placeOrder(res.locals.user, b.confirmationId, b.confirmLargeOrder));
});
app.get('/api/orders/:id', requireUser, async (req, res) => void res.json(await shop.trackOrder(res.locals.user, String(req.params.id))));
app.post('/api/orders/:id/cancel', requireUser, async (req, res) => void res.json(await shop.cancelOrder(res.locals.user, String(req.params.id))));

app.post('/api/chat', requireUser, chatHandler);
app.post('/mcp', requireUser, mcpHandler);
app.all('/mcp', (_req, res) => void res.status(405).set('Allow', 'POST').end());

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof z.ZodError) return void res.status(400).json({ error: 'invalid_input', issues: err.issues });
  if (err instanceof shop.ShopError) return void res.status(err.status).json({ error: err.code });
  console.error(err);
  res.status(err.status ?? 500).json({ error: 'request_failed' });
};
app.use(onError);
