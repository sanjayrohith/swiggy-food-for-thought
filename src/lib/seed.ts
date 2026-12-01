import { getDb, getSqlite, kvSet, schema } from "@/lib/db";
import type { MealSlot } from "@/lib/db/schema";
import { resetMockCart } from "@/lib/mcp/mock-server";
import { resetClients } from "@/lib/mcp/client";
import { isoDate } from "@/lib/state";
import sampleMenu from "../../public/samples/mess-menu.json";

export interface MenuEntry {
  day: string;
  meal: MealSlot;
  dishes: string[];
}

export const SAMPLE_MENU = sampleMenu as { title: string; entries: MenuEntry[] };

export function saveMenu(entries: MenuEntry[]): void {
  const db = getDb();
  db.delete(schema.messMenu).run();
  for (const e of entries) if (e.dishes.length) db.insert(schema.messMenu).values({ day: e.day, meal: e.meal, dishes: e.dishes }).run();
}

/** Wipe everything except OAuth credentials (so a connected Swiggy account survives a demo reset). */
export function resetDb(): void {
  const sqlite = getSqlite();
  sqlite.exec(`DELETE FROM profile; DELETE FROM mess_menu; DELETE FROM meal_log; DELETE FROM orders; DELETE FROM order_locks;
    DELETE FROM kv WHERE key NOT LIKE 'oauth:%' AND key NOT LIKE 'settings:%';`);
  resetMockCart();
}

const HISTORY: { daysAgo: number; restaurant: string; item: string; price: number; discount: number; protein: number; kcal: number; healthy: boolean; coupon: string | null }[] = [
  { daysAgo: 6, restaurant: "Anna's Egg Corner", item: "Egg Bhurji (3 eggs) + 2 Chapati", price: 109, discount: 0, protein: 24, kcal: 470, healthy: true, coupon: null },
  { daysAgo: 5, restaurant: "Grill Theory", item: "Grilled Chicken Breast (200 g)", price: 189, discount: 60, protein: 46, kcal: 380, healthy: true, coupon: "GRILL60" },
  { daysAgo: 4, restaurant: "Kovai Biryani House", item: "Chicken Biryani", price: 229, discount: 0, protein: 28, kcal: 720, healthy: false, coupon: null },
  { daysAgo: 3, restaurant: "Paneer Point Bowls", item: "Paneer Tikka Bowl", price: 179, discount: 36, protein: 28, kcal: 560, healthy: true, coupon: "PANEER50" },
  { daysAgo: 2, restaurant: "Anna's Egg Corner", item: "Egg Bhurji (3 eggs) + 2 Chapati", price: 109, discount: 25, protein: 24, kcal: 470, healthy: true, coupon: "EGGFREE" },
  { daysAgo: 1, restaurant: "Grill Theory", item: "Peri Peri Grilled Chicken Bowl", price: 219, discount: 60, protein: 38, kcal: 560, healthy: true, coupon: "GRILL60" },
];

/** Meal statuses for the previous 6 days (index 0 = 6 days ago). */
const PAST_STATUS: Record<MealSlot, ("ate" | "half" | "skipped")[]> = {
  breakfast: ["ate", "ate", "skipped", "ate", "ate", "half"],
  lunch: ["ate", "half", "ate", "ate", "ate", "ate"],
  snacks: ["skipped", "ate", "ate", "skipped", "ate", "ate"],
  dinner: ["skipped", "ate", "skipped", "ate", "ate", "half"],
};

export function seedDemoPersona(): void {
  resetDb();
  resetClients();
  const db = getDb();
  db.insert(schema.profile).values({
    id: 1, name: "Arjun", college: "CIT, Coimbatore", hostel: "Hostel B", deliveryPoint: "Hostel B Gate 2", dietType: "nonveg",
    allergies: [], proteinGoal: 90, calorieGoal: 2400, dailyBudget: 200, dataSource: "demo", createdAt: new Date().toISOString(),
  }).run();
  saveMenu(SAMPLE_MENU.entries);

  const now = new Date();
  for (let i = 6; i >= 1; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const date = isoDate(d);
    for (const meal of Object.keys(PAST_STATUS) as MealSlot[]) db.insert(schema.mealLog).values({ date, meal, status: PAST_STATUS[meal][6 - i] }).run();
  }
  // Today: ate breakfast, ate lunch, half snacks, SKIPPED tonight's dinner (chapati + dal).
  const today = isoDate(now);
  const todayStatus: Record<MealSlot, "ate" | "half" | "skipped"> = { breakfast: "ate", lunch: "ate", snacks: "half", dinner: "skipped" };
  for (const meal of Object.keys(todayStatus) as MealSlot[]) db.insert(schema.mealLog).values({ date: today, meal, status: todayStatus[meal] }).run();

  for (const h of HISTORY) {
    const d = new Date(now);
    d.setDate(now.getDate() - h.daysAgo);
    d.setHours(21, 10, 0, 0);
    const delivery = 25, taxes = Math.round(h.price * 0.05 + 5);
    db.insert(schema.orders).values({
      id: `MM-HIST${h.daysAgo}`, date: isoDate(d), createdAt: d.toISOString(), restaurantName: h.restaurant,
      items: [{ name: h.item, quantity: 1, price: h.price }], itemTotal: h.price, discount: h.discount,
      toPay: h.price + delivery + taxes - h.discount, proteinG: h.protein, kcal: h.kcal, couponCode: h.coupon,
      healthy: h.healthy, simulated: true, status: "DELIVERED", etaMinutes: 25,
    }).run();
  }
  kvSet("demo:seededAt", new Date().toISOString());
}
