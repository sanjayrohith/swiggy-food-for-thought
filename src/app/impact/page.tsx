import { FlaskConical } from "lucide-react";
import { GoalBars, StatTile } from "@/components/ui-bits";

/** /impact — "For Swiggy": SIMULATED pilot metrics (seeded, not real data). */
const KPIS = [
  { label: "Orders / student / month", value: "7.4", sub: "baseline 6.1 · +21%" },
  { label: "Healthy-category share", value: "46%", sub: "baseline 17% of orders" },
  { label: "Week-4 repeat rate", value: "63%", sub: "students ordering in week 4" },
  { label: "Coupon cost / incremental order", value: "₹22", sub: "vs ₹38 blanket student promo" },
];
const WEEKLY_HEALTHY = [
  { label: "Wk 0", value: 17 },
  { label: "Wk 1", value: 31 },
  { label: "Wk 2", value: 39 },
  { label: "Wk 3", value: 44 },
  { label: "Wk 4", value: 46 },
];
const LATE_NIGHT = [
  { label: "Mon", value: 112 }, { label: "Tue", value: 98 }, { label: "Wed", value: 131 }, { label: "Thu", value: 104 },
  { label: "Fri", value: 152 }, { label: "Sat", value: 166 }, { label: "Sun", value: 143 },
];

export default function Impact() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-stone-500">For Swiggy</p>
          <h1 className="text-3xl font-medium text-stone-900">Campus pilot: what MessMate would move</h1>
          <p className="mt-1 max-w-2xl text-stone-600">Hostel students already eat 3–4 mess meals a day. MessMate turns the meals they skip into planned, higher-protein Swiggy orders, inside a budget they set.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-900">
          <FlaskConical className="size-4" /> Simulated pilot data
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {KPIS.map((k) => <StatTile key={k.label} label={k.label} value={k.value} sub={k.sub} className="p-5" />)}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-white p-5">
          <h2 className="font-medium text-stone-900">Healthy-category share of orders</h2>
          <p className="mb-4 text-sm text-stone-500">% of pilot orders tagged EatRight / high-protein, by week</p>
          <GoalBars data={WEEKLY_HEALTHY} goal={40} unit="%" height={180} />
          <p className="mt-2 text-xs text-stone-500">Dashed line: pilot target of 40%.</p>
        </section>
        <section className="rounded-2xl border bg-white p-5">
          <h2 className="font-medium text-stone-900">Orders after skipped mess dinners</h2>
          <p className="mb-4 text-sm text-stone-500">Orders/day across both campuses, 8–11 pm, week 4</p>
          <GoalBars data={LATE_NIGHT} goal={120} unit="" height={180} />
          <p className="mt-2 text-xs text-stone-500">Dashed line: pre-pilot daily average.</p>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border bg-white p-5 lg:col-span-2">
          <h2 className="font-medium text-stone-900">Pilot plan</h2>
          <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-3">
            <div><dt className="text-stone-500">Campuses</dt><dd className="font-medium">2 (Coimbatore + Chennai), ~800 hostel students</dd></div>
            <div><dt className="text-stone-500">Duration</dt><dd className="font-medium">4 weeks + 2-week holdout read</dd></div>
            <div><dt className="text-stone-500">Design</dt><dd className="font-medium">Hostel-block randomised: MessMate vs. standard app</dd></div>
          </dl>
          <ol className="mt-5 grid gap-3 text-sm sm:grid-cols-4">
            {[
              ["Week 0", "Mess menus digitised with mess committees; onboarding at hostel gates"],
              ["Week 1–2", "Copilot live; budget + protein goals; COD-only, human confirmation always"],
              ["Week 3", "Targeted coupons only when they close a protein gap"],
              ["Week 4", "Read: orders/student, healthy share, repeat, coupon cost per incremental order"],
            ].map(([w, d]) => (
              <li key={w} className="rounded-xl bg-stone-50 p-3"><div className="font-mono text-xs text-stone-500">{w}</div><div className="mt-1 text-stone-700">{d}</div></li>
            ))}
          </ol>
        </section>
        <section className="rounded-2xl border bg-white p-5">
          <h2 className="font-medium text-stone-900">Guardrails at pilot scale</h2>
          <ul className="mt-3 space-y-2 text-sm text-stone-700">
            <li>0 orders placed without a human tap (by design: the agent can&apos;t reach place_food_order)</li>
            <li>Every cart ≤ student budget and ≤ ₹1000 cap</li>
            <li>Diet + allergy checks in code, before every cart write</li>
            <li>Rate-limit friendly: ≤ 12 tool calls per request, deduped</li>
          </ul>
        </section>
      </div>
      <p className="text-xs text-stone-500">All numbers on this page are simulated for the case competition and do not come from Swiggy.</p>
    </div>
  );
}
