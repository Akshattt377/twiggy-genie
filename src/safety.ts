export const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'] as const;
export const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];
export interface SafetyDish { veg_type: string; jain_friendly: boolean; allergens: string[] }
export interface SafetyRestaurant { is_open: boolean; open_hours: string }

export function dietAllows(diet: Diet, d: SafetyDish): boolean {
  switch (diet) {
    case 'jain': return d.veg_type === 'veg' && d.jain_friendly;
    case 'veg': return d.veg_type === 'veg';
    case 'eggetarian': return d.veg_type === 'veg' || d.veg_type === 'egg';
    case 'nonveg': return true;
    default: return false; // unknown diet: fail closed
  }
}

export function isOpen(r: SafetyRestaurant, now = new Date(), enforceHours = process.env.ENFORCE_HOURS === 'true') {
  if (!r.is_open) return false;
  if (!enforceHours) return true;
  const ist = new Date(now.getTime() + 330 * 60_000);
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const [from, to] = r.open_hours.split('-').map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
  return from <= to ? mins >= from && mins < to : mins >= from || mins < to; // overnight hours wrap
}

/** Returns every reason the dish must be blocked. Empty array = safe. */
export function checkSafety(
  user: { diet: Diet; allergens: string[] },
  dish: SafetyDish,
  restaurant: SafetyRestaurant,
  extraAllergens: string[] = [], // said in chat, e.g. "no peanuts"
): string[] {
  const reasons: string[] = [];
  if (!isOpen(restaurant)) reasons.push('restaurant_closed');
  if (!dietAllows(user.diet, dish)) reasons.push(`breaks_diet:${user.diet}`);
  const avoid = new Set([...user.allergens, ...extraAllergens]);
  for (const a of dish.allergens) if (avoid.has(a)) reasons.push(`allergen:${a}`);
  return reasons;
}
