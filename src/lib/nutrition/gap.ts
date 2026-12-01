/** Pure nutrition/budget gap maths — unit tested in gap.test.ts. */

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}
export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

export type EatStatus = "pending" | "ate" | "half" | "skipped";
export const STATUS_FACTOR: Record<EatStatus, number> = { pending: 0, ate: 1, half: 0.5, skipped: 0 };

export function addMacros(a: Macros, b: Macros, factor = 1): Macros {
  return { kcal: a.kcal + b.kcal * factor, protein: a.protein + b.protein * factor, carbs: a.carbs + b.carbs * factor, fat: a.fat + b.fat * factor };
}
export function round(m: Macros): Macros {
  return { kcal: Math.round(m.kcal), protein: Math.round(m.protein), carbs: Math.round(m.carbs), fat: Math.round(m.fat) };
}

export interface MealInput {
  status: EatStatus;
  dishes: Macros[];
}
export interface OrderInput {
  toPay: number;
  macros: Macros;
}
export interface Goals {
  proteinGoal: number;
  calorieGoal: number;
  dailyBudget: number;
}

export interface DayState {
  consumed: Macros;
  fromMess: Macros;
  fromOrders: Macros;
  proteinGap: number;
  calorieGap: number;
  spent: number;
  budgetRemaining: number;
  /** min(remaining daily budget, ₹1000 Swiggy cap) */
  spendCap: number;
  nudge: string | null;
}

export const SWIGGY_CART_CAP = 1000;
export const NUDGE_THRESHOLD_G = 15;

export function computeDayState(goals: Goals, meals: MealInput[], orders: OrderInput[]): DayState {
  const fromMess = meals.reduce((acc, m) => m.dishes.reduce((a, d) => addMacros(a, d, STATUS_FACTOR[m.status]), acc), ZERO);
  const fromOrders = orders.reduce((acc, o) => addMacros(acc, o.macros), ZERO);
  const consumed = addMacros(fromMess, fromOrders);
  const spent = orders.reduce((s, o) => s + o.toPay, 0);
  const proteinGap = Math.max(0, Math.round(goals.proteinGoal - consumed.protein));
  const calorieGap = Math.max(0, Math.round(goals.calorieGoal - consumed.kcal));
  const budgetRemaining = Math.max(0, Math.round(goals.dailyBudget - spent));
  const spendCap = Math.min(budgetRemaining, SWIGGY_CART_CAP);
  const nudge = proteinGap > NUDGE_THRESHOLD_G ? `You're ${proteinGap} g short on protein, ₹${budgetRemaining} left` : null;
  return { consumed: round(consumed), fromMess: round(fromMess), fromOrders: round(fromOrders), proteinGap, calorieGap, spent: Math.round(spent), budgetRemaining, spendCap, nudge };
}

/** Rough all-in price before the cart exists: item + delivery (~₹25) + taxes/charges (~5% + ₹5). */
export function estimateAllIn(price: number): number {
  return Math.round(price + 25 + price * 0.05 + 5);
}

export interface ScoreInput {
  protein: number;
  kcal: number;
  price: number;
  etaMinutes: number;
  rating?: number;
}

/** Rank delivery options (0..~1.3): protein per rupee, gap fit, ETA, rating, and "filling" when asked. */
export function optionScore(o: ScoreInput, proteinGap: number, wantsFilling = false): number {
  const perRupee = Math.min(o.protein / Math.max(o.price, 1) / 0.4, 1); // 0.4 g/₹ ≈ best-in-class
  const gapFit = proteinGap > 0 ? Math.min(o.protein / proteinGap, 1) : 0.5;
  const eta = Math.max(0, 1 - o.etaMinutes / 60);
  const rating = Math.min((o.rating ?? 4) / 5, 1);
  const filling = Math.max(0, Math.min((o.kcal - 250) / 250, 1));
  return 0.45 * perRupee + 0.3 * gapFit + 0.1 * eta + 0.1 * rating + (wantsFilling ? 0.3 : 0.05) * filling;
}

export function wantsFillingFrom(text: string): boolean {
  return /filling|full|hungry|starving|heavy|proper meal|skipped (dinner|lunch)/i.test(text);
}
