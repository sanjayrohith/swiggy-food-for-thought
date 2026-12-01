import { and, desc, eq } from "drizzle-orm";
import { getDb, kvGet, schema } from "@/lib/db";
import type { MealSlot, MealStatus, Profile } from "@/lib/db/schema";
import { computeDayState, type DayState, type Macros } from "@/lib/nutrition/gap";
import { lookupDish } from "@/lib/nutrition/mess";

export const MEALS: MealSlot[] = ["breakfast", "lunch", "snacks", "dinner"];
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type Day = (typeof DAYS)[number];

export function isoDate(d = new Date()): string {
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60_000).toISOString().slice(0, 10);
}
export function dayOf(date: string): Day {
  const js = new Date(`${date}T12:00:00`).getDay(); // 0 = Sunday
  return DAYS[(js + 6) % 7];
}

export function getProfile(): Profile | undefined {
  return getDb().select().from(schema.profile).where(eq(schema.profile.id, 1)).get();
}

export interface DishView extends Macros {
  name: string;
  confidence: "high" | "low";
  source: string;
}

const FALLBACK: Macros = { kcal: 150, protein: 4, carbs: 20, fat: 5 };

export function dishMacros(name: string): DishView {
  const hit = lookupDish(name);
  if (hit) return { name, kcal: hit.kcal, protein: hit.protein, carbs: hit.carbs, fat: hit.fat, confidence: "high", source: hit.source };
  const llm = kvGet<Macros>(`nutri:${name.toLowerCase()}`);
  if (llm) return { name, ...llm, confidence: "low", source: "Claude estimate (low confidence)" };
  return { name, ...FALLBACK, confidence: "low", source: "default estimate (low confidence)" };
}

export interface MealView {
  meal: MealSlot;
  status: MealStatus;
  dishes: DishView[];
  totals: Macros;
}

export interface TodayView {
  date: string;
  day: Day;
  profile: Profile;
  meals: MealView[];
  state: DayState;
  ordersToday: { id: string; restaurantName: string; toPay: number; proteinG: number; createdAt: string }[];
}

export function getToday(date = isoDate()): TodayView | null {
  const profile = getProfile();
  if (!profile) return null;
  const db = getDb();
  const day = dayOf(date);
  const menu = db.select().from(schema.messMenu).where(eq(schema.messMenu.day, day)).all();
  const log = db.select().from(schema.mealLog).where(eq(schema.mealLog.date, date)).all();
  const orders = db.select().from(schema.orders).where(eq(schema.orders.date, date)).orderBy(desc(schema.orders.createdAt)).all();

  const meals: MealView[] = MEALS.map((meal) => {
    const dishes = (menu.find((m) => m.meal === meal)?.dishes ?? []).map(dishMacros);
    const status = log.find((l) => l.meal === meal)?.status ?? "pending";
    const totals = dishes.reduce((a, d) => ({ kcal: a.kcal + d.kcal, protein: a.protein + d.protein, carbs: a.carbs + d.carbs, fat: a.fat + d.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
    return { meal, status, dishes, totals };
  });

  const state = computeDayState(
    { proteinGoal: profile.proteinGoal, calorieGoal: profile.calorieGoal, dailyBudget: profile.dailyBudget },
    meals.map((m) => ({ status: m.status, dishes: m.dishes })),
    orders.map((o) => ({ toPay: o.toPay, macros: { kcal: o.kcal, protein: o.proteinG, carbs: 0, fat: 0 } })),
  );
  return { date, day, profile, meals, state, ordersToday: orders.map((o) => ({ id: o.id, restaurantName: o.restaurantName, toPay: o.toPay, proteinG: o.proteinG, createdAt: o.createdAt })) };
}

export function setMealStatus(date: string, meal: MealSlot, status: MealStatus): void {
  const db = getDb();
  const existing = db.select().from(schema.mealLog).where(and(eq(schema.mealLog.date, date), eq(schema.mealLog.meal, meal))).get();
  if (existing) db.update(schema.mealLog).set({ status }).where(eq(schema.mealLog.id, existing.id)).run();
  else db.insert(schema.mealLog).values({ date, meal, status }).run();
}
