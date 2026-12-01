import fs from "node:fs";
import path from "node:path";
import bundled from "../../../data/mess-nutrition.json";
import type { Macros } from "./gap";

export interface DishNutrition extends Macros {
  name: string;
  serving: string;
  confidence: "high" | "low";
  source: string;
}

interface BundledDish { name: string; serving: string; kcal: number; protein: number; carbs: number; fat: number; aliases: string[] }
const db = bundled as { source: string; dishes: BundledDish[] };

const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

interface Entry { key: string; dish: Omit<DishNutrition, "confidence"> }
let index: Entry[] | null = null;

/** If an INDB CSV is dropped into data/ (data/indb.csv), prefer it. Expected columns include food_name, energy_kcal, protein_g, carb_g, fat_g. */
function loadIndb(): Entry[] {
  const file = path.join(process.cwd(), "data", "indb.csv");
  if (!fs.existsSync(file)) return [];
  const [header, ...rows] = fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
  const cols = header.split(",").map((c) => c.trim().toLowerCase());
  const col = (...names: string[]) => cols.findIndex((c) => names.includes(c));
  const iName = col("food_name", "name"), iK = col("energy_kcal", "kcal"), iP = col("protein_g", "protein"), iC = col("carb_g", "carbohydrate_g", "carbs"), iF = col("fat_g", "fat");
  if (iName < 0 || iK < 0 || iP < 0) return [];
  return rows.map((r) => r.split(",")).filter((c) => c[iName]).map((c) => ({
    key: norm(c[iName]),
    dish: { name: c[iName].trim(), serving: "per 100 g (INDB)", kcal: +c[iK] || 0, protein: +c[iP] || 0, carbs: iC >= 0 ? +c[iC] || 0 : 0, fat: iF >= 0 ? +c[iF] || 0 : 0, source: "INDB (data/indb.csv)" },
  }));
}

function getIndex(): Entry[] {
  if (index) return index;
  const indb = loadIndb();
  const bundledEntries = db.dishes.flatMap((d) =>
    [d.name, ...d.aliases].map((k) => ({ key: norm(k), dish: { name: d.name, serving: d.serving, kcal: d.kcal, protein: d.protein, carbs: d.carbs, fat: d.fat, source: db.source } })),
  );
  index = [...indb, ...bundledEntries];
  return index;
}

/** Deterministic lookup: exact → alias → longest contained key. Returns null when unknown. */
export function lookupDish(name: string): DishNutrition | null {
  const q = norm(name);
  if (!q) return null;
  const idx = getIndex();
  const exact = idx.find((e) => e.key === q);
  if (exact) return { ...exact.dish, confidence: "high" };
  const contained = idx.filter((e) => e.key.length >= 3 && (q.includes(e.key) || e.key.includes(q))).sort((a, b) => b.key.length - a.key.length)[0];
  if (contained) return { ...contained.dish, name, confidence: "high" };
  return null;
}

export const NUTRITION_SOURCE = db.source;
export const DISH_COUNT = db.dishes.length;
