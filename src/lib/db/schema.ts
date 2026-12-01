import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const profile = sqliteTable("profile", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  college: text("college").notNull().default(""),
  hostel: text("hostel").notNull().default(""),
  deliveryPoint: text("delivery_point").notNull().default(""),
  dietType: text("diet_type", { enum: ["veg", "egg", "nonveg"] }).notNull(),
  allergies: text("allergies", { mode: "json" }).$type<string[]>().notNull().default([]),
  proteinGoal: integer("protein_goal").notNull(),
  calorieGoal: integer("calorie_goal").notNull().default(2200),
  dailyBudget: integer("daily_budget").notNull(),
  dataSource: text("data_source", { enum: ["demo", "swiggy"] }).notNull().default("demo"),
  createdAt: text("created_at").notNull(),
});

export const messMenu = sqliteTable("mess_menu", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  day: text("day").notNull(),
  meal: text("meal", { enum: ["breakfast", "lunch", "snacks", "dinner"] }).notNull(),
  dishes: text("dishes", { mode: "json" }).$type<string[]>().notNull(),
});

export const mealLog = sqliteTable("meal_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  meal: text("meal", { enum: ["breakfast", "lunch", "snacks", "dinner"] }).notNull(),
  status: text("status", { enum: ["pending", "ate", "half", "skipped"] }).notNull(),
});

export const orders = sqliteTable("orders", {
  id: text("id").primaryKey(),
  date: text("date").notNull(),
  createdAt: text("created_at").notNull(),
  restaurantName: text("restaurant_name").notNull(),
  items: text("items", { mode: "json" }).$type<{ name: string; quantity: number; price: number }[]>().notNull(),
  itemTotal: real("item_total").notNull(),
  discount: real("discount").notNull().default(0),
  toPay: real("to_pay").notNull(),
  proteinG: real("protein_g").notNull().default(0),
  kcal: real("kcal").notNull().default(0),
  couponCode: text("coupon_code"),
  healthy: integer("healthy", { mode: "boolean" }).notNull().default(false),
  simulated: integer("simulated", { mode: "boolean" }).notNull().default(true),
  status: text("status").notNull(),
  etaMinutes: integer("eta_minutes").notNull().default(25),
});

export const kv = sqliteTable("kv", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const orderLocks = sqliteTable("order_locks", {
  lockKey: text("lock_key").primaryKey(),
  orderId: text("order_id"),
  createdAt: text("created_at").notNull(),
});

export type Profile = typeof profile.$inferSelect;
export type MessMenuRow = typeof messMenu.$inferSelect;
export type MealLogRow = typeof mealLog.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type MealSlot = MessMenuRow["meal"];
export type MealStatus = MealLogRow["status"];
