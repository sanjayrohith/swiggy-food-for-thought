"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ban, Bike, CircleCheck, Loader2, MapPin, ShieldCheck, TicketPercent, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skel } from "@/components/ui-bits";
import { useApp } from "@/components/app-state";
import { PoweredBy } from "@/components/mode-badge";
import { getJson } from "@/lib/client/stream";
import { cn } from "@/lib/utils";
import type { CartReview, TraceEvent } from "@/lib/agent/events";

export default function Confirm() {
  const router = useRouter();
  const { upsertTrace } = useApp();
  const [review, setReview] = useState<CartReview | null | undefined>(undefined);
  const [confirmText, setConfirmText] = useState("");
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    getJson<{ review: CartReview | null }>("/api/agent/review").then((r) => setReview(r.review));
  }, []);

  async function place() {
    if (!review || inFlight.current) return; // client-side double-tap guard; the server has its own idempotency lock
    inFlight.current = true;
    setPlacing(true);
    setError(null);
    try {
      const res = await fetch("/api/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reviewId: review.id, confirmText }) });
      const j = (await res.json()) as { ok: boolean; orderId?: string; error?: string; traces?: TraceEvent[] };
      j.traces?.forEach(upsertTrace);
      if (!j.ok || !j.orderId) throw new Error(j.error ?? "Order failed");
      router.push(`/order/${encodeURIComponent(j.orderId)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Order failed");
      inFlight.current = false;
      setPlacing(false);
    }
  }

  if (review === undefined) return <div className="space-y-3 p-5"><Skel className="h-8 w-40" /><Skel className="h-40" /><Skel className="h-32" /><Skel className="h-40" /></div>;
  if (review === null)
    return (
      <div className="p-6 text-center text-sm text-stone-500">
        No cart to review yet. <Link href="/chat" className="font-medium text-brand">Ask MessMate</Link>
      </div>
    );

  const p = review.pricing;
  const needsType = !review.simulate;
  const canPlace = review.allowed && (!needsType || confirmText === "CONFIRM") && !placing;

  return (
    <div className="pb-6">
      <header className="flex items-center gap-2 px-4 pb-2 pt-3">
        <Link href="/chat" className="rounded-full p-2 text-stone-500 hover:bg-stone-100" aria-label="Back"><ArrowLeft className="size-4" /></Link>
        <div>
          <h1 className="text-base font-medium text-stone-900">Review your order</h1>
          <p className="text-[11px] text-stone-500">Nothing is ordered until you tap the button below</p>
        </div>
      </header>

      <section className="mx-4 rounded-2xl border bg-white p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-stone-900">{review.restaurantName}</h2>
          <span className="flex items-center gap-1 text-xs text-stone-500"><Bike className="size-3.5" /> ~{review.etaMinutes} min</span>
        </div>
        <ul className="mt-3 space-y-2">
          {review.items.map((i) => (
            <li key={i.menu_item_id} className="flex items-start gap-2 text-sm">
              <span className={cn("mt-1 inline-block size-2.5 shrink-0 rounded-[3px] border", i.isVeg ? "border-emerald-600 bg-emerald-500/20" : "border-red-600 bg-red-500/20")} />
              <span className="flex-1 text-stone-800">{i.name} <span className="text-stone-400">× {i.quantity}</span></span>
              <span className="tabular-nums text-stone-900">₹{i.price}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-stone-50 p-2 text-center">
          {[["protein", `${review.macros.protein}g`], ["kcal", review.macros.kcal], ["carbs", `${review.macros.carbs}g`], ["fat", `${review.macros.fat}g`]].map(([k, v]) => (
            <div key={k}><div className={cn("text-sm font-medium tabular-nums", k === "protein" && "text-stone-900")}>{v}</div><div className="text-[11px] text-stone-500">{k}</div></div>
          ))}
        </div>
        <p className="mt-1.5 text-center text-[11px] text-stone-400">Macros are estimated from the dish name, not provided by the restaurant</p>
      </section>

      <section className="mx-4 mt-3 rounded-2xl border bg-white p-4 text-sm">
        <div className="space-y-1.5">
          <Row k="Item total" v={`₹${p.itemTotal}`} />
          <Row k="Delivery" v={`₹${p.delivery}`} />
          <Row k="Taxes & charges" v={`₹${p.taxes}`} />
          {review.coupon && <Row k={<span className="flex items-center gap-1 text-emerald-700"><TicketPercent className="size-3.5" /> {review.coupon.code}</span>} v={<span className="text-emerald-700">−₹{review.coupon.savings}</span>} />}
        </div>
        <div className="mt-2.5 flex items-center justify-between border-t pt-2.5">
          <span className="font-medium text-stone-900">To pay · Cash on delivery</span>
          <span className="text-lg font-medium tabular-nums text-stone-900">₹{p.toPay}</span>
        </div>
        {review.coupon && <p className="mt-1 text-xs text-emerald-700">You save ₹{review.coupon.savings} with the best available coupon.</p>}
        <p className="mt-3 flex items-start gap-1.5 text-xs text-stone-500"><MapPin className="mt-0.5 size-3.5 shrink-0" /><span><b className="font-medium text-stone-700">{review.deliveryPoint}</b><br />{review.addressLine}</span></p>
      </section>

      <section className="mx-4 mt-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-medium text-emerald-900"><ShieldCheck className="size-4" /> Guardrails checked</h3>
        <ul className="mt-2 space-y-1.5">
          {review.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-xs">
              {c.passed ? <CircleCheck className="mt-px size-3.5 shrink-0 text-emerald-600" /> : c.severity === "warn" ? <TriangleAlert className="mt-px size-3.5 shrink-0 text-amber-600" /> : <Ban className="mt-px size-3.5 shrink-0 text-red-600" />}
              <span className={c.passed ? "text-emerald-950" : "text-red-800"}>
                {c.label}
                {c.detail && <span className="text-stone-500"> · {c.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-emerald-800/70">Checked by MessMate&apos;s policy code, not by the AI.</p>
      </section>

      <div className="mx-4 mt-4 space-y-2">
        {needsType && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-3">
            <p className="text-xs text-red-800">This places a <b>real Swiggy order</b>. Type CONFIRM to enable the button.</p>
            <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="CONFIRM" className="mt-2 h-10 bg-white font-mono" />
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button variant="brand" onClick={place} disabled={!canPlace} className="h-14 w-full rounded-2xl text-base">
          {placing && <Loader2 className="size-4 animate-spin" />}
          {placing ? "Placing order…" : `Place order · ₹${p.toPay}`}
        </Button>
        <p className="text-center text-[11px] text-stone-500">{review.simulate ? "Demo mode: the order is simulated, nothing is sent to Swiggy." : "Payment: cash on delivery."} <PoweredBy /></p>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between text-stone-600">
      <span>{k}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}
