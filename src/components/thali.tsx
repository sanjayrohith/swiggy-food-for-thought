import { cn } from "@/lib/utils";

export type MealMark = "pending" | "ate" | "half" | "skipped";

const LABELS = ["breakfast", "lunch", "snacks", "dinner"];

/** Wedge from angle a0 to a1 (degrees, 0 = 12 o'clock, clockwise), between radii r0 and r1, centred at 12,12. */
function wedge(a0: number, a1: number, r0: number, r1: number): string {
  const p = (a: number, r: number) => {
    const t = ((a - 90) * Math.PI) / 180;
    return `${(12 + r * Math.cos(t)).toFixed(2)} ${(12 + r * Math.sin(t)).toFixed(2)}`;
  };
  return `M ${p(a0, r0)} L ${p(a0, r1)} A ${r1} ${r1} 0 0 1 ${p(a1, r1)} L ${p(a1, r0)} A ${r0} ${r0} 0 0 0 ${p(a0, r0)} Z`;
}

/** Compartments go clockwise from top-left, the way a day goes: breakfast, lunch, snacks, dinner. */
const SPANS: [number, number][] = [
  [-84, -6],
  [6, 84],
  [96, 174],
  [186, 264],
];

/**
 * MessMate's signature: the steel partition plate from the hostel mess, one compartment per meal.
 * Filled = ate, inner half filled = ate half, dashed = skipped, faint = not logged yet.
 */
export function Thali({ meals, size = 20, className, title }: { meals: MealMark[]; size?: number; className?: string; title?: string }) {
  const label = title ?? meals.map((m, i) => `${LABELS[i]} ${m === "ate" ? "eaten" : m === "half" ? "half eaten" : m}`).join(", ");
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={cn("shrink-0 text-stone-700", className)} role="img" aria-label={label}>
      <title>{label}</title>
      <circle cx="12" cy="12" r="11.25" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.25" />
      {SPANS.map(([a0, a1], i) => {
        const m = meals[i] ?? "pending";
        const full = wedge(a0, a1, 2, 8.75);
        if (m === "ate") return <path key={i} d={full} fill="currentColor" />;
        if (m === "half")
          return (
            <g key={i}>
              <path d={full} fill="none" stroke="currentColor" strokeWidth="1" />
              <path d={wedge(a0, a1, 2, 5.5)} fill="currentColor" />
            </g>
          );
        if (m === "skipped") return <path key={i} d={full} fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1.4 1.1" />;
        return <path key={i} d={full} fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" />;
      })}
    </svg>
  );
}
