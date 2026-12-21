"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CircleCheck, Loader2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useApp } from "@/components/app-state";
import { cn } from "@/lib/utils";

/** /demo — wipe the DB and seed the "Arjun" persona so the recorded journey is repeatable. */
export default function DemoReset() {
  const { status, refreshStatus, clearTraces, setChat } = useApp();
  const [state, setState] = useState<"working" | "done" | "error">("working");
  useEffect(() => {
    sessionStorage.clear();
    clearTraces();
    setChat(() => []);
    fetch("/api/demo/reset", { method: "POST" })
      .then((r) => (r.ok ? setState("done") : setState("error")))
      .then(() => refreshStatus())
      .catch(() => setState("error"));
  }, [refreshStatus, clearTraces, setChat]);

  return (
    <div className="flex min-h-full flex-col justify-center gap-6 p-6">
      <div className="flex items-center gap-2 text-sm text-stone-600">
        {state === "working" ? <Loader2 className="size-4 animate-spin" /> : <CircleCheck className="size-4 text-emerald-600" />}
        {state === "working" ? "Resetting demo data…" : state === "done" ? "Demo data ready" : "Reset failed — check the server log"}
      </div>
      <div className="rounded-2xl border bg-white p-5">
        <p className="text-xs text-stone-500">Demo persona</p>
        <h1 className="mt-1 text-2xl font-medium">Arjun, 2nd year</h1>
        <p className="text-sm text-stone-500">Hostel B · CIT, Coimbatore</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          {[
            ["Protein goal", "90 g / day"],
            ["Food budget", "₹200 / day"],
            ["Diet", "Non-veg"],
            ["Delivery point", "Hostel B Gate 2"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-stone-50 p-3">
              <dt className="text-[11px] text-stone-500">{k}</dt>
              <dd className="font-medium text-stone-900">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 rounded-xl bg-stone-100 p-3 text-sm text-stone-700">Tonight he skipped the mess dinner (chapati + dal). 7 days of history are seeded.</p>
        {status?.hosted && <p className="mt-3 text-xs text-stone-500">This demo is private to your browser. Restaurants are sample data and no real order can be placed.</p>}
      </div>
      <div className="grid gap-2">
        <Link href="/today" className={cn(buttonVariants({ variant: "brand", size: "lg" }), "h-12 rounded-2xl text-base", state !== "done" && "pointer-events-none opacity-50")}>
          Open Today
        </Link>
        <Link href="/onboarding" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 rounded-2xl")}>
          Start from onboarding
        </Link>
      </div>
    </div>
  );
}
