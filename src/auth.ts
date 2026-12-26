import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { query } from './db.js';
import { ALLERGENS, DIETS } from './safety.js';

const CITIES: Record<string, [number, number]> = {
  Bengaluru: [12.968, 77.587], Chennai: [13.069, 80.275], Delhi: [28.622, 77.215],
  Hyderabad: [17.389, 78.48], Mumbai: [19.059, 72.878], Pune: [18.512, 73.874],
};

// Unknown allergens are rejected, never silently dropped.
export const Profile = z.object({
  diet: z.enum(DIETS),
  allergens: z.array(z.enum(ALLERGENS)).default([]),
  city: z.enum(Object.keys(CITIES) as [string, ...string[]]),
  budget: z.number().int().positive().default(500),
  address: z.string().max(300).default(''),
  lat: z.number().optional(),
  lng: z.number().optional(),
});
export const Credentials = z.object({ email: z.string().email().toLowerCase(), password: z.string().min(8).max(100) });

const kdf = promisify(scrypt) as (p: string, s: string, n: number) => Promise<Buffer>;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export async function createUser(email: string, password: string, p: z.infer<typeof Profile>) {
  const salt = randomBytes(16).toString('hex');
  const hash = `${salt}:${(await kdf(password, salt, 64)).toString('hex')}`;
  const [lat, lng] = CITIES[p.city];
  const { rows } = await query(
    `insert into users (id,email,password_hash,diet,allergens,city,address,lat,lng,budget)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (email) do nothing returning id`,
    [randomUUID(), email, hash, p.diet, JSON.stringify(p.allergens), p.city, p.address, p.lat ?? lat, p.lng ?? lng, p.budget]);
  return rows[0]?.id as string | undefined;
}

export async function login(email: string, password: string) {
  const { rows } = await query('select id, password_hash from users where email=$1', [email]);
  if (!rows[0]) return;
  const [salt, hash] = rows[0].password_hash.split(':');
  return timingSafeEqual(await kdf(password, salt, 64), Buffer.from(hash, 'hex')) ? (rows[0].id as string) : undefined;
}

export async function issueToken(userId: string) {
  const token = randomBytes(32).toString('base64url');
  await query(`insert into tokens values ($1,$2, now() + interval '7 days')`, [sha(token), userId]);
  return token;
}

export const requireUser: RequestHandler = async (req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  const { rows } = token
    ? await query(`select u.id,u.email,u.diet,u.allergens,u.city,u.address,u.lat,u.lng,u.budget from tokens t
        join users u on u.id=t.user_id where t.token_hash=$1 and t.expires_at > now()`, [sha(token)])
    : { rows: [] };
  if (!rows[0]) return void res.status(401).json({ error: 'unauthorized' });
  res.locals.user = rows[0];
  next();
};
