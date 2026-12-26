import express, { type ErrorRequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { query } from './db.js';
import { Credentials, Profile, createUser, issueToken, login, requireUser } from './auth.js';

export const app = express();
app.use(express.json({ limit: '100kb' }));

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

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof z.ZodError) return void res.status(400).json({ error: 'invalid_input', issues: err.issues });
  console.error(err);
  res.status(err.status ?? 500).json({ error: 'request_failed' });
};
app.use(onError);
