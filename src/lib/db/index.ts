import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import path from "node:path";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import * as schema from "./schema";

const DDL = `
CREATE TABLE IF NOT EXISTS profile (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, college TEXT NOT NULL DEFAULT '', hostel TEXT NOT NULL DEFAULT '',
  delivery_point TEXT NOT NULL DEFAULT '', diet_type TEXT NOT NULL, allergies TEXT NOT NULL DEFAULT '[]',
  protein_goal INTEGER NOT NULL, calorie_goal INTEGER NOT NULL DEFAULT 2200, daily_budget INTEGER NOT NULL,
  data_source TEXT NOT NULL DEFAULT 'demo', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mess_menu (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, meal TEXT NOT NULL, dishes TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meal_log (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, meal TEXT NOT NULL, status TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS meal_log_date_meal ON meal_log(date, meal);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, date TEXT NOT NULL, created_at TEXT NOT NULL, restaurant_name TEXT NOT NULL, items TEXT NOT NULL,
  item_total REAL NOT NULL, discount REAL NOT NULL DEFAULT 0, to_pay REAL NOT NULL, protein_g REAL NOT NULL DEFAULT 0,
  kcal REAL NOT NULL DEFAULT 0, coupon_code TEXT, healthy INTEGER NOT NULL DEFAULT 0, simulated INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL, eta_minutes INTEGER NOT NULL DEFAULT 25);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS order_locks (lock_key TEXT PRIMARY KEY, order_id TEXT, created_at TEXT NOT NULL);
`;

type DB = BetterSQLite3Database<typeof schema>;
const g = globalThis as unknown as { __messmateDb?: DB; __messmateSqlite?: Database.Database };

export function getSqlite(): Database.Database {
  if (!g.__messmateSqlite) {
    const file = process.env.MESSMATE_DB ?? path.join(process.cwd(), "data", "messmate.db");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const sqlite = new Database(file);
    sqlite.pragma("journal_mode = WAL");
    sqlite.exec(DDL);
    g.__messmateSqlite = sqlite;
  }
  return g.__messmateSqlite;
}

export function getDb(): DB {
  if (!g.__messmateDb) g.__messmateDb = drizzle(getSqlite(), { schema });
  return g.__messmateDb;
}

export function kvGet<T>(key: string): T | undefined {
  const row = getDb().select().from(schema.kv).where(eq(schema.kv.key, key)).get();
  return row ? (JSON.parse(row.value) as T) : undefined;
}

export function kvSet(key: string, value: unknown): void {
  const v = JSON.stringify(value);
  getDb().insert(schema.kv).values({ key, value: v }).onConflictDoUpdate({ target: schema.kv.key, set: { value: v } }).run();
}

export function kvDelete(key: string): void {
  getDb().delete(schema.kv).where(eq(schema.kv.key, key)).run();
}

export { schema };
