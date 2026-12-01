import { describe, expect, it } from "vitest";
import { computeDayState, estimateAllIn, optionScore, wantsFillingFrom, type Macros } from "./gap";

const m = (protein: number, kcal = 100): Macros => ({ protein, kcal, carbs: 10, fat: 2 });
const goals = { proteinGoal: 90, calorieGoal: 2400, dailyBudget: 200 };

describe("computeDayState", () => {
  it("weights mess meals by status: ate=1, half=0.5, skipped/pending=0", () => {
    const s = computeDayState(goals, [
      { status: "ate", dishes: [m(10), m(5)] },
      { status: "half", dishes: [m(20)] },
      { status: "skipped", dishes: [m(30)] },
      { status: "pending", dishes: [m(40)] },
    ], []);
    expect(s.fromMess.protein).toBe(25);
    expect(s.proteinGap).toBe(65);
  });

  it("adds delivery orders to intake and spend", () => {
    const s = computeDayState(goals, [{ status: "ate", dishes: [m(40, 900)] }], [{ toPay: 140, macros: m(30, 500) }]);
    expect(s.consumed.protein).toBe(70);
    expect(s.consumed.kcal).toBe(1400);
    expect(s.spent).toBe(140);
    expect(s.budgetRemaining).toBe(60);
    expect(s.spendCap).toBe(60);
  });

  it("never reports a negative gap or budget", () => {
    const s = computeDayState(goals, [{ status: "ate", dishes: [m(120, 3000)] }], [{ toPay: 260, macros: m(0, 0) }]);
    expect(s.proteinGap).toBe(0);
    expect(s.calorieGap).toBe(0);
    expect(s.budgetRemaining).toBe(0);
  });

  it("caps the spend at the ₹1000 Swiggy limit", () => {
    expect(computeDayState({ ...goals, dailyBudget: 5000 }, [], []).spendCap).toBe(1000);
  });

  it("nudges only when the protein gap is above 15 g", () => {
    expect(computeDayState(goals, [{ status: "ate", dishes: [m(58)] }], [{ toPay: 60, macros: m(0, 0) }]).nudge).toBe("You're 32 g short on protein, ₹140 left");
    expect(computeDayState(goals, [{ status: "ate", dishes: [m(76)] }], []).nudge).toBeNull();
  });
});

describe("ranking helpers", () => {
  it("estimates all-in price with delivery and taxes", () => {
    expect(estimateAllIn(100)).toBe(135);
  });
  it("prefers more protein per rupee", () => {
    const cheap = optionScore({ protein: 25, kcal: 300, price: 60, etaMinutes: 20 }, 45);
    const pricey = optionScore({ protein: 25, kcal: 300, price: 180, etaMinutes: 20 }, 45);
    expect(cheap).toBeGreaterThan(pricey);
  });
  it("boosts filling dishes when the user asks for something filling", () => {
    const light = { protein: 24, kcal: 250, price: 100, etaMinutes: 20 };
    const heavy = { protein: 24, kcal: 520, price: 100, etaMinutes: 20 };
    expect(optionScore(heavy, 45, true) - optionScore(light, 45, true)).toBeGreaterThan(optionScore(heavy, 45, false) - optionScore(light, 45, false));
    expect(wantsFillingFrom("something filling under 150")).toBe(true);
    expect(wantsFillingFrom("quick snack")).toBe(false);
  });
});
