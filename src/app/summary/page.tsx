"use client";

import { useEffect, useState } from "react";
import { Leaf } from "lucide-react";
import { GoalBars, ScreenHeader, SectionTitle, Skel, StatTile } from "@/components/ui-bits";
import { Thali } from "@/components/thali";
import { getJson } from "@/lib/client/stream";
import type { WeeklySummary } from "@/lib/summary";

export default function Summary() {
  const [s, setS] = useState<WeeklySummary | null>(null);
  useEffect(() => {
    getJson<{ summary: WeeklySummary }>("/api/summary").then((r) => setS(r.summary));
  }, []);
  if (!s) return <div className="space-y-3 p-5"><Skel className="h-8 w-40" /><Skel className="h-48" /><Skel className="h-40" /></div>;
  const goal = s.days[0]?.goal ?? 90;
  const saved = s.impulsiveBaseline - s.spent;

  return (
    <div className="pb-6">
      <ScreenHeader title="Your week" subtitle="Last 7 days, mess + MessMate orders" />
      <section className="mx-5 rounded-2xl border bg-white p-4">
        <SectionTitle action={<span className="text-xs text-stone-500">{s.daysHit}/7 days on target</span>}>Protein per day</SectionTitle>
        <GoalBars data={s.days.map((d) => ({ label: d.label, value: d.protein, highlight: d.label === "Today" }))} goal={goal} />
        <div className="mt-2 flex gap-[2px]" aria-label="Mess meals eaten each day">
          {s.days.map((d) => (
            <div key={d.date} className="flex flex-1 justify-center">
              <Thali meals={d.meals} size={18} className={d.label === "Today" ? "text-stone-900" : "text-stone-500"} />
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-stone-400">Estimated from the mess menu and order macros. A day counts as on target at ≥90% of goal. Plates show the four mess meals: filled eaten, dashed skipped.</p>
      </section>

      <div className="mx-5 mt-3 grid grid-cols-2 gap-2.5">
        <StatTile label="Spent on delivery" value={`₹${s.spent}`} sub={<>vs ~₹{s.impulsiveBaseline} for {s.orders} impulsive orders{saved > 0 && <span className="text-emerald-700"> · ₹{saved} less</span>}</>} />
        <StatTile label="Coupons saved" value={`₹${s.couponSaved}`} sub="best COD coupon auto-applied" />
        <StatTile label="High-protein orders" value={`${s.healthyPct}%`} sub={`${s.orders} orders this week`} />
        <StatTile label="Protein per order" value={`${s.avgProteinPerOrder} g`} sub="average, estimated" />
      </div>

      <section className="mx-5 mt-4">
        <SectionTitle>Recent orders</SectionTitle>
        <ul className="divide-y rounded-2xl border bg-white">
          {s.recentOrders.map((o) => (
            <li key={o.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-stone-900">{o.item}</div>
                <div className="flex items-center gap-1 text-xs text-stone-500">
                  {o.restaurantName} · {Math.round(o.proteinG)} g
                  {o.healthy && <Leaf className="size-3.5 text-stone-400" strokeWidth={1.5} aria-label="high-protein" />}
                </div>
              </div>
              <span className="tabular-nums text-stone-900">₹{Math.round(o.toPay)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-stone-400">“Impulsive” baseline assumes ~₹285 for a typical unplanned late-night hostel order.</p>
      </section>
    </div>
  );
}
