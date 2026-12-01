import { gte } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getToday, isoDate } from "@/lib/state";

/** Assumption used for the "vs impulsive" comparison: a typical unplanned late-night hostel order. */
export const TYPICAL_IMPULSE_ORDER = 285;

export interface SummaryDay {
  date: string;
  label: string;
  protein: number;
  goal: number;
  hit: boolean;
  spent: number;
  meals: ("pending" | "ate" | "half" | "skipped")[];
}

export function getWeeklySummary() {
  const days: SummaryDay[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const date = isoDate(d);
    const t = getToday(date);
    if (!t) continue;
    const protein = t.state.consumed.protein;
    days.push({ date, label: i === 0 ? "Today" : d.toLocaleDateString("en-IN", { weekday: "short" }), protein, goal: t.profile.proteinGoal, hit: protein >= t.profile.proteinGoal * 0.9, spent: t.state.spent, meals: t.meals.map((m) => m.status) });
  }
  const since = days[0]?.date ?? isoDate();
  const orders = getDb().select().from(schema.orders).where(gte(schema.orders.date, since)).all();
  const spent = Math.round(orders.reduce((s, o) => s + o.toPay, 0));
  const saved = Math.round(orders.reduce((s, o) => s + o.discount, 0));
  const healthy = orders.filter((o) => o.healthy).length;
  return {
    days,
    daysHit: days.filter((d) => d.hit).length,
    orders: orders.length,
    spent,
    impulsiveBaseline: orders.length * TYPICAL_IMPULSE_ORDER,
    couponSaved: saved,
    healthyPct: orders.length ? Math.round((healthy / orders.length) * 100) : 0,
    avgProteinPerOrder: orders.length ? Math.round(orders.reduce((s, o) => s + o.proteinG, 0) / orders.length) : 0,
    recentOrders: orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5).map((o) => ({ id: o.id, restaurantName: o.restaurantName, item: o.items[0]?.name ?? "", toPay: o.toPay, proteinG: o.proteinG, healthy: o.healthy, date: o.date })),
  };
}
export type WeeklySummary = ReturnType<typeof getWeeklySummary>;
