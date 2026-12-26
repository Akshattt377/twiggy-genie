import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { query } from './db.js';
import { ALLERGENS, checkSafety, type Diet } from './safety.js';

export interface User { id: string; diet: Diet; allergens: string[]; city: string; address: string; lat: number; lng: number; budget: number }
export class ShopError extends Error {
  constructor(public code: string, public status = 409) { super(code); }
}
const LARGE_ORDER = 2000;
const step = () => Number(process.env.SIM_STEP_SECONDS ?? 30);
const Allergens = z.array(z.enum(ALLERGENS)).default([]);

export const SearchInput = z.object({
  text: z.string().optional(), restaurant: z.string().optional(), cuisine: z.string().optional(),
  vegOnly: z.boolean().optional(), maxPrice: z.number().optional(), minRating: z.number().optional(),
  maxEtaMinutes: z.number().optional(), minSpice: z.number().optional(), maxSpice: z.number().optional(),
  avoidAllergens: Allergens, limit: z.number().int().min(1).max(30).default(10),
});

// 25 km/h average, straight-line distance
export function etaMinutes(u: { lat: number; lng: number }, r: { lat: number; lng: number }, prep: number) {
  const rad = Math.PI / 180;
  const x = (r.lng - u.lng) * rad * Math.cos(((r.lat + u.lat) / 2) * rad);
  const km = Math.hypot(x, (r.lat - u.lat) * rad) * 6371;
  return Math.ceil(prep + (km / 25) * 60);
}

// Restaurant descriptions are never selected, so injected text cannot reach an agent.
const SELECT = `select d.id, d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens, d.price, d.prep_minutes, d.rating,
  r.id as restaurant_id, r.name as restaurant, r.cuisine, r.city, r.lat, r.lng, r.is_open, r.open_hours, r.rating as restaurant_rating
  from dishes d join restaurants r on r.id = d.restaurant_id`;

const view = (u: User, d: any) => ({
  dishId: d.id as string, name: d.name as string, restaurantId: d.restaurant_id as string, restaurant: d.restaurant as string,
  cuisine: d.cuisine as string, price: d.price as number, rating: d.rating as number, spiceLevel: d.spice_level as number,
  vegType: d.veg_type as string, allergens: d.allergens as string[], etaMinutes: etaMinutes(u, d, d.prep_minutes),
});

export async function search(u: User, input: unknown) {
  const f = SearchInput.parse(input);
  const { rows } = await query(`${SELECT} where r.city = $1`, [u.city]);
  const has = (value: string, part?: string) => !part || value.toLowerCase().includes(part.toLowerCase());
  return rows
    .filter((d) => checkSafety(u, d, d, f.avoidAllergens).length === 0)
    .filter((d) => has(d.name, f.text) && has(d.restaurant, f.restaurant) && has(d.cuisine, f.cuisine))
    .map((d) => view(u, d))
    .filter((d) => (!f.vegOnly || d.vegType === 'veg') && d.price <= (f.maxPrice ?? Infinity)
      && d.rating >= (f.minRating ?? 0) && d.etaMinutes <= (f.maxEtaMinutes ?? Infinity)
      && d.spiceLevel >= (f.minSpice ?? 0) && d.spiceLevel <= (f.maxSpice ?? 5))
    .sort((a, b) => b.rating - a.rating || a.price - b.price)
    .slice(0, f.limit);
}

export async function menu(u: User, restaurantId: string) {
  const { rows } = await query(`${SELECT} where r.id = $1 and r.city = $2 order by d.id`, [restaurantId, u.city]);
  if (!rows.length) throw new ShopError('restaurant_not_found', 404);
  return rows.filter((d) => checkSafety(u, d, d).length === 0).map((d) => view(u, d));
}

async function loadCart(u: User) {
  const { rows } = await query('select items, avoid from carts where user_id=$1', [u.id]);
  return (rows[0] ?? { items: {}, avoid: [] }) as { items: Record<string, number>; avoid: string[] };
}

export async function viewCart(u: User) {
  const cart = await loadCart(u);
  const { rows } = await query(`${SELECT} where d.id in (select jsonb_object_keys($1::jsonb)) order by d.id`, [JSON.stringify(cart.items)]);
  const items = rows.map((d) => ({ ...view(u, d), quantity: cart.items[d.id], warnings: checkSafety(u, d, d, cart.avoid) }));
  const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  return { items, total, budget: u.budget, overBudget: total > u.budget, needsExtraConfirmation: total > LARGE_ORDER, avoiding: cart.avoid };
}

export const CartInput = z.object({
  dishId: z.string(), quantity: z.number().int().min(0).max(20), avoidAllergens: Allergens,
});

/** Sets the quantity of one dish (0 removes it). */
export async function setCartItem(u: User, input: unknown) {
  const { dishId, quantity, avoidAllergens } = CartInput.parse(input);
  const cart = await loadCart(u);
  const avoid = [...new Set([...cart.avoid, ...avoidAllergens])];
  if (quantity === 0) delete cart.items[dishId];
  else {
    const { rows } = await query(`${SELECT} where d.id = $1 and r.city = $2`, [dishId, u.city]);
    const dish = rows[0];
    if (!dish) throw new ShopError('dish_not_found', 404);
    const reasons = checkSafety(u, dish, dish, avoid);
    if (reasons.length) throw new ShopError(reasons.join(','));
    const others = Object.keys(cart.items).filter((id) => id !== dishId);
    if (others.length) {
      const found = await query('select restaurant_id from dishes where id=$1', [others[0]]);
      if (found.rows[0].restaurant_id !== dish.restaurant_id) throw new ShopError('cart_has_other_restaurant');
    }
    cart.items[dishId] = quantity;
  }
  await query(`insert into carts values ($1,$2,$3) on conflict (user_id) do update set items=$2, avoid=$3`,
    [u.id, JSON.stringify(cart.items), JSON.stringify(avoid)]);
  return viewCart(u);
}

const fingerprint = (c: Awaited<ReturnType<typeof viewCart>>) => JSON.stringify(c.items.map((i) => [i.dishId, i.quantity, i.price]));

async function checkedCart(u: User) {
  const cart = await viewCart(u);
  if (!cart.items.length) throw new ShopError('cart_empty');
  const bad = cart.items.flatMap((i) => i.warnings);
  if (bad.length) throw new ShopError(bad.join(','));
  return cart;
}

export async function previewOrder(u: User) {
  const cart = await checkedCart(u);
  const confirmationId = randomUUID();
  await query(`insert into previews (id,user_id,snapshot,expires_at) values ($1,$2,$3, now() + interval '5 minutes')`,
    [confirmationId, u.id, JSON.stringify(cart)]);
  return { confirmationId, expiresInSeconds: 300, ...cart };
}

export async function placeOrder(u: User, confirmationId: string, confirmLargeOrder = false) {
  const found = await query('select snapshot from previews where id=$1 and user_id=$2 and not used and expires_at > now()', [confirmationId, u.id]);
  if (!found.rows[0]) throw new ShopError('invalid_or_expired_confirmation');
  const snapshot = found.rows[0].snapshot;
  const cart = await checkedCart(u);
  if (fingerprint(cart) !== fingerprint(snapshot)) throw new ShopError('cart_changed_preview_again');
  if (cart.total > LARGE_ORDER && !confirmLargeOrder) throw new ShopError('large_order_needs_extra_confirmation');
  // Single atomic update: the same id can never place two orders.
  const claimed = await query('update previews set used=true where id=$1 and not used returning id', [confirmationId]);
  if (!claimed.rows[0]) throw new ShopError('invalid_or_expired_confirmation');
  const orderId = randomUUID();
  await query('insert into orders (id,user_id,snapshot) values ($1,$2,$3)', [orderId, u.id, JSON.stringify(cart)]);
  await query('delete from carts where user_id=$1', [u.id]);
  return trackOrder(u, orderId);
}

const STATUSES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

/** Simulator: status follows elapsed time, so it survives restarts. */
export async function trackOrder(u: User, orderId: string) {
  const { rows } = await query(`select snapshot, cancelled, extract(epoch from now() - created_at) as age
    from orders where id=$1 and user_id=$2`, [orderId, u.id]);
  if (!rows[0]) throw new ShopError('order_not_found', 404);
  const { snapshot, cancelled, age } = rows[0];
  const status = cancelled ? 'CANCELLED' : STATUSES[Math.min(4, Math.floor(Number(age) / step()))];
  return { orderId, status, total: snapshot.total as number, items: snapshot.items };
}

export async function cancelOrder(u: User, orderId: string) {
  await trackOrder(u, orderId);
  const { rows } = await query(`update orders set cancelled=true where id=$1 and user_id=$2 and not cancelled
    and created_at > now() - make_interval(secs => $3) returning id`, [orderId, u.id, step() * 2]);
  if (!rows[0]) throw new ShopError('too_late_to_cancel');
  return trackOrder(u, orderId);
}
