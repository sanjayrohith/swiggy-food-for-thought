"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Single-value meter ring. Track is neutral; the value arc carries the accent. */
export function Ring({ value, max, label, unit, sub, color = "var(--brand-bright)", size = 92 }: { value: number; max: number; label: string; unit?: string; sub?: string; color?: string; size?: number }) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(value / max, 1) : 0;
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" role="img" aria-label={`${label}: ${value} of ${max}${unit ?? ""}`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#ececec" strokeWidth={stroke} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: "stroke-dashoffset 500ms var(--ease)" }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-medium tabular-nums leading-none text-stone-900">
            {unit === "₹" ? "₹" : ""}
            {Math.round(value)}
            {unit && unit !== "₹" ? <span className="text-xs font-medium text-stone-500">{unit}</span> : null}
          </span>
          <span className="mt-0.5 text-[11px] tabular-nums text-stone-500">of {unit === "₹" ? "₹" : ""}{max}{unit && unit !== "₹" ? unit : ""}</span>
        </div>
      </div>
      <span className="text-[11px] font-medium text-stone-700">{label}</span>
      {sub && <span className="-mt-1 text-[11px] text-stone-500">{sub}</span>}
    </div>
  );
}

export function StatTile({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-2xl border bg-white p-4", className)}>
      <div className="text-xs text-stone-500">{label}</div>
      <div className="mt-1 text-[28px] font-medium leading-none tabular-nums text-stone-900">{value}</div>
      {sub && <div className="mt-2 text-xs text-stone-500">{sub}</div>}
    </div>
  );
}

/** Single-series bar chart with a dashed goal line and per-bar hover tooltip. */
export function GoalBars({ data, goal, unit = "g", height = 140 }: { data: { label: string; value: number; highlight?: boolean }[]; goal: number; unit?: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(goal * 1.15, ...data.map((d) => d.value)) || 1;
  const goalY = height - (goal / max) * height;
  return (
    <div className="relative">
      <div className="relative" style={{ height }}>
        <div className="absolute inset-x-0 border-t border-dashed border-stone-400" style={{ top: goalY }} />
        <span className="absolute right-0 -translate-y-full pb-0.5 text-[11px] text-stone-500" style={{ top: goalY }}>
          goal {goal}
          {unit}
        </span>
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {data.map((d, i) => (
            <div key={d.label} className="relative flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <div
                className={cn("w-[60%] max-w-7 rounded-t-[4px] transition-opacity duration-150", d.highlight ? "bg-brand-bright" : d.value >= goal * 0.9 ? "bg-stone-600" : "bg-stone-300", hover !== null && hover !== i && "opacity-50")}
                style={{ height: `${Math.max((d.value / max) * 100, 1.5)}%` }}
              />
              {hover === i && (
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-md bg-stone-900 px-2 py-1 text-[11px] text-white shadow">
                  {d.label}: <span className="font-medium tabular-nums">{d.value}{unit}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex gap-[2px]">
        {data.map((d) => (
          <span key={d.label} className={cn("flex-1 text-center text-[11px]", d.highlight ? "font-medium text-stone-900" : "text-stone-500")}>
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h2 className="text-sm font-medium text-stone-900">{children}</h2>
      {action}
    </div>
  );
}

export function ScreenHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
      <div>
        <h1 className="text-xl font-medium text-stone-900">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-stone-500">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}

export function Skel({ className }: { className?: string }) {
  return <div className={cn("relative overflow-hidden rounded-xl bg-stone-200/70", className)}><div className="shimmer absolute inset-0" /></div>;
}
