import 'dotenv/config';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

const url = process.env.DATABASE_URL;
const client: any = url ? new pg.Pool({ connectionString: url }) : new PGlite(process.env.PGDATA ?? '.pgdata');
export const query = (sql: string, params?: unknown[]): Promise<{ rows: any[] }> => client.query(sql, params);
export const close = (): Promise<void> => (url ? client.end() : client.close());

export async function migrate() {
  await query(`create table if not exists users (id uuid primary key, email text unique not null, password_hash text not null,
    diet text not null check (diet in ('veg','jain','eggetarian','nonveg')), allergens jsonb not null default '[]',
    city text not null, address text not null default '', lat float8 not null, lng float8 not null,
    budget int not null default 500 check (budget > 0))`);
  await query(`create table if not exists tokens (token_hash text primary key,
    user_id uuid not null references users on delete cascade, expires_at timestamptz not null)`);
  await query(`create table if not exists restaurants (id text primary key, name text, city text, cuisine text,
    description text, lat float8, lng float8, rating float8, open_hours text, is_open boolean, price_band int)`);
  await query(`create table if not exists dishes (id text primary key, restaurant_id text references restaurants,
    name text, veg_type text, jain_friendly boolean, spice_level int, allergens jsonb, price int,
    prep_minutes int, rating float8)`);
}

export async function migrateShop() {
  await query(`create table if not exists carts (user_id uuid primary key references users on delete cascade,
    items jsonb not null default '{}', avoid jsonb not null default '[]')`);
  await query(`create table if not exists previews (id text primary key, user_id uuid not null references users on delete cascade,
    snapshot jsonb not null, expires_at timestamptz not null, used boolean not null default false)`);
  await query(`create table if not exists orders (id text primary key, user_id uuid not null references users on delete cascade,
    snapshot jsonb not null, cancelled boolean not null default false, created_at timestamptz not null default now())`);
}
