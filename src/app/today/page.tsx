"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Receipt } from "lucide-react";
import { Thali } from "@/components/thali";
import { Ring, ScreenHeader, SectionTitle, Skel } from "@/components/ui-bits";
import { getJson, sendJson } from "@/lib/client/stream";
import { cn } from "@/lib/utils";
import type { TodayView } from "@/lib/state";

type Status = "pending" | "ate" | "half" | "skipped";
const STATUS_OPTS: { v: Status; label: string }[] = [
  { v: "ate", label: "Ate it" },
  { v: "half", label: "Ate half" },
  { v: "skipped", label: "Skipped" },
];
const MEAL_TIME: Record<string, string> = { breakfast: "7–9 am", lunch: "12–2 pm", snacks: "4:30 pm", dinner: "7:30–9:30 pm" };

function todayTitle() {
  return new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
}

export default function Today() {
  const router = useRouter();
  const [t, setT] = useState<TodayView | null | undefined>(undefined);

  const load = useCallback(async () => {
    const r = await getJson<{ today: TodayView | null }>("/api/today");
    if (!r.today) router.replace("/onboarding");
    setT(r.today);
  }, [router]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the request resolves
    void load();
  }, [load]);

  async function mark(meal: string, status: Status) {
    setT((prev) => (prev ? { ...prev, meals: prev.meals.map((m) => (m.meal === meal ? { ...m, status } : m)) } : prev));
    const r = await sendJson<{ today: TodayView }>("/api/today/meal", { meal, status });
    setT(r.today);
  }

  if (!t) {
    return (
      <div className="space-y-4 p-5">
        <Skel className="h-10 w-48" />
        <Skel className="h-36" />
        <Skel className="h-16" />
        <Skel className="h-28" />
        <Skel className="h-28" />
      </div>
    );
  }

  const { profile, state, meals } = t;
  const hungryText = `I'm hungry — something filling under ${Math.min(state.budgetRemaining, 200)}${meals.find((m) => m.meal === "dinner")?.status === "skipped" ? ", I skipped dinner" : ""}`;

  return (
    <div className="pb-6">
      <ScreenHeader
        title={todayTitle()}
        subtitle={`${profile.hostel || "Hostel"} mess · ${profile.name}`}
        right={
          <div className="flex items-center gap-3 pt-1">
            <Thali meals={meals.map((m) => m.status)} size={24} />
            <Link href="/menu" className="rounded-lg border bg-white px-3 py-1.5 text-xs text-stone-600 transition-colors hover:text-stone-900">Edit menu</Link>
          </div>
        }
      />

      <section className="mx-5 rounded-2xl border bg-white px-3 py-5">
        <div className="grid grid-cols-3">
          <Ring value={state.consumed.protein} max={profile.proteinGoal} unit="g" label="Protein" sub={state.proteinGap > 0 ? `${state.proteinGap} g to go` : "Goal met"} size={100} />
          <Ring value={state.consumed.kcal} max={profile.calorieGoal} label="Calories" sub="kcal" color="#a8a29e" />
          <Ring value={state.spent} max={profile.dailyBudget} unit="₹" label="Spent" sub={`₹${state.budgetRemaining} left`} color="#78716c" />
        </div>
        <p className="mt-3 text-center text-[11px] text-stone-400">Mess macros are estimates (approx., IFCT 2017 / INDB)</p>
      </section>

      {state.nudge && (
        <p className="mx-5 mt-3 rounded-2xl border bg-white px-4 py-3 text-sm text-stone-700">
          <span className="font-medium tabular-nums text-brand">{state.proteinGap} g</span> short on protein · <span className="font-medium tabular-nums text-stone-900">₹{state.budgetRemaining}</span> left today
        </p>
      )}

      <div className="mx-5 mt-3">
        <Link
          href={`/chat?q=${encodeURIComponent(hungryText)}`}
          className="flex h-14 w-full items-center justify-between rounded-2xl bg-brand px-5 text-base font-medium text-white transition-[background-color,transform] duration-150 ease-[var(--ease)] hover:bg-brand/90 active:scale-[0.98]"
        >
          I&apos;m hungry
          <span className="flex items-center gap-1 text-sm text-white/85">
            Fill my gap <ArrowRight className="size-4" />
          </span>
        </Link>
      </div>

      <section className="mt-6 px-5">
        <SectionTitle>Today&apos;s mess</SectionTitle>
        <div className="space-y-2.5">
          {meals.map((m) => (
            <article key={m.meal} className={cn("rounded-2xl border bg-white p-4 transition-colors", m.status === "skipped" && "bg-stone-50")}>
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm font-medium capitalize text-stone-900">{m.meal}</h3>
                <span className="text-[11px] text-stone-400">{MEAL_TIME[m.meal]}</span>
              </div>
              <p className={cn("mt-0.5 text-sm text-stone-600", m.status === "skipped" && "text-stone-400 line-through decoration-stone-300")}>
                {m.dishes.length ? m.dishes.map((d) => d.name).join(", ") : "No menu for this meal"}
              </p>
              {m.dishes.length > 0 && (
                <p className="mt-1 text-[11px] tabular-nums text-stone-500">
                  ~{Math.round(m.totals.protein)} g protein · {Math.round(m.totals.kcal)} kcal
                  {m.dishes.some((d) => d.confidence === "low") && <span className="text-amber-600"> · some low-confidence</span>}
                </p>
              )}
              <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1">
                {STATUS_OPTS.map((o) => (
                  <button
                    key={o.v}
                    onClick={() => mark(m.meal, m.status === o.v ? "pending" : o.v)}
                    className={cn(
                      "rounded-lg py-1.5 text-xs font-medium transition-colors duration-150",
                      m.status === o.v ? (o.v === "skipped" ? "bg-stone-800 text-white" : "bg-white text-stone-900 shadow-sm") : "text-stone-500 hover:text-stone-800",
                    )}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      {t.ordersToday.length > 0 && (
        <section className="mt-6 px-5">
          <SectionTitle>Ordered today</SectionTitle>
          {t.ordersToday.map((o) => (
            <Link key={o.id} href={`/order/${o.id}`} className="mb-2 flex items-center gap-3 rounded-2xl border bg-white p-3">
              <Receipt className="size-4 text-stone-400" />
              <div className="flex-1 text-sm">
                <div className="font-medium text-stone-900">{o.restaurantName}</div>
                <div className="text-xs text-stone-500">~{Math.round(o.proteinG)} g protein (est.)</div>
              </div>
              <span className="text-sm font-medium tabular-nums">₹{Math.round(o.toPay)}</span>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
