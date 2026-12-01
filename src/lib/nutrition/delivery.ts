import type { Macros } from "./gap";

/**
 * Estimated macros for delivery dishes. Swiggy MCP does not return nutrition, so MessMate
 * estimates from the dish name/description with keyword rules. Always labelled "estimated" in UI.
 */
interface Rule { re: RegExp; m: Macros; healthy: boolean }
const RULES: Rule[] = [
  { re: /whey|protein shake/i, m: { kcal: 280, protein: 30, carbs: 28, fat: 5 }, healthy: true },
  { re: /grilled chicken breast|chicken breast/i, m: { kcal: 380, protein: 46, carbs: 12, fat: 14 }, healthy: true },
  { re: /tandoori chicken/i, m: { kcal: 420, protein: 44, carbs: 6, fat: 22 }, healthy: true },
  { re: /grilled chicken bowl|chicken bowl|peri peri/i, m: { kcal: 560, protein: 38, carbs: 62, fat: 16 }, healthy: true },
  { re: /pepper chicken|chicken dry/i, m: { kcal: 560, protein: 36, carbs: 46, fat: 24 }, healthy: false },
  { re: /chicken tikka wrap|chicken wrap/i, m: { kcal: 430, protein: 26, carbs: 44, fat: 16 }, healthy: true },
  { re: /chicken 65/i, m: { kcal: 480, protein: 34, carbs: 18, fat: 30 }, healthy: false },
  { re: /chicken biryani|biryani/i, m: { kcal: 720, protein: 28, carbs: 88, fat: 26 }, healthy: false },
  { re: /salna|parotta/i, m: { kcal: 640, protein: 18, carbs: 72, fat: 30 }, healthy: false },
  { re: /fish fry|fish/i, m: { kcal: 380, protein: 34, carbs: 10, fat: 22 }, healthy: true },
  { re: /paneer tikka bowl|paneer bowl/i, m: { kcal: 560, protein: 28, carbs: 58, fat: 22 }, healthy: true },
  { re: /paneer bhurji/i, m: { kcal: 520, protein: 26, carbs: 42, fat: 26 }, healthy: true },
  { re: /paneer steak|grilled paneer|paneer/i, m: { kcal: 430, protein: 26, carbs: 12, fat: 30 }, healthy: true },
  { re: /soya/i, m: { kcal: 470, protein: 30, carbs: 58, fat: 12 }, healthy: true },
  { re: /egg bhurji.*chapati|bhurji.*chapati/i, m: { kcal: 470, protein: 24, carbs: 40, fat: 22 }, healthy: true },
  { re: /boiled egg/i, m: { kcal: 300, protein: 25, carbs: 2, fat: 20 }, healthy: true },
  { re: /omelette|omelet/i, m: { kcal: 200, protein: 13, carbs: 3, fat: 15 }, healthy: true },
  { re: /kothu/i, m: { kcal: 620, protein: 20, carbs: 70, fat: 28 }, healthy: false },
  { re: /egg dosa/i, m: { kcal: 260, protein: 11, carbs: 30, fat: 10 }, healthy: true },
  { re: /sprouts|sundal/i, m: { kcal: 210, protein: 12, carbs: 28, fat: 6 }, healthy: true },
  { re: /chilla/i, m: { kcal: 330, protein: 17, carbs: 36, fat: 12 }, healthy: true },
  { re: /greek yogurt|parfait/i, m: { kcal: 260, protein: 15, carbs: 32, fat: 7 }, healthy: true },
  { re: /peanut butter.*shake|peanut/i, m: { kcal: 420, protein: 18, carbs: 46, fat: 18 }, healthy: true },
  { re: /rajma/i, m: { kcal: 480, protein: 16, carbs: 78, fat: 10 }, healthy: true },
  { re: /curd rice|thayir/i, m: { kcal: 300, protein: 8, carbs: 48, fat: 8 }, healthy: true },
  { re: /meals|thali/i, m: { kcal: 620, protein: 16, carbs: 100, fat: 16 }, healthy: true },
  { re: /sambar rice/i, m: { kcal: 420, protein: 11, carbs: 70, fat: 10 }, healthy: true },
  { re: /idli.*vada|idli/i, m: { kcal: 360, protein: 11, carbs: 54, fat: 11 }, healthy: true },
  { re: /ragi dosa|dosa/i, m: { kcal: 220, protein: 5, carbs: 36, fat: 6 }, healthy: true },
  { re: /lassi/i, m: { kcal: 260, protein: 8, carbs: 40, fat: 7 }, healthy: false },
  { re: /chaas|buttermilk/i, m: { kcal: 45, protein: 2, carbs: 5, fat: 2 }, healthy: true },
  { re: /chicken/i, m: { kcal: 450, protein: 30, carbs: 25, fat: 22 }, healthy: false },
  { re: /egg/i, m: { kcal: 250, protein: 13, carbs: 20, fat: 12 }, healthy: true },
];

export interface DeliveryEstimate extends Macros {
  healthy: boolean;
  confidence: "estimated" | "low";
}

export function estimateDeliveryMacros(name: string, description = "", quantity = 1): DeliveryEstimate {
  const text = `${name} ${description}`;
  const rule = RULES.find((r) => r.re.test(name)) ?? RULES.find((r) => r.re.test(text));
  const m = rule?.m ?? { kcal: 400, protein: 10, carbs: 55, fat: 14 };
  return {
    kcal: m.kcal * quantity,
    protein: m.protein * quantity,
    carbs: m.carbs * quantity,
    fat: m.fat * quantity,
    healthy: rule?.healthy ?? false,
    confidence: rule ? "estimated" : "low",
  };
}

/** "EatRight / high-protein" classification used in the weekly summary and impact view. */
export function isHighProtein(m: Macros): boolean {
  return m.protein >= 20 && (m.protein * 4) / Math.max(m.kcal, 1) >= 0.2;
}
