"use client";

import { cn } from "@/lib/utils";
import { useApp } from "./app-state";

export function ModeBadge({ compact = false }: { compact?: boolean }) {
  const { status } = useApp();
  if (!status) return <span className="h-5 w-24 rounded-md bg-stone-200" />;
  const live = status.mode === "live";
  return (
    <span
      title={live ? "Calls go to https://mcp.swiggy.com/food" : "In-process mock server with the same tool names and schemas"}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-0.5 font-mono text-[11px]",
        live ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-800",
      )}
    >
      <span className={cn("size-1.5 rounded-full", live ? "bg-emerald-500" : "bg-amber-500")} />
      {compact ? (live ? "LIVE" : status.label) : status.label}
    </span>
  );
}

export function PoweredBy({ className }: { className?: string }) {
  return <span className={cn("text-[11px] text-stone-500", className)}>Powered by Swiggy</span>;
}
