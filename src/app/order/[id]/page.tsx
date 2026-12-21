"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Bike, Check, ChefHat, CircleCheck, House, PackageCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skel } from "@/components/ui-bits";
import { getJson } from "@/lib/client/stream";
import { cn } from "@/lib/utils";
import type { OrderRow } from "@/lib/db/schema";

const STEPS = [
  { label: "Order confirmed", sub: "Restaurant accepted your order", icon: CircleCheck },
  { label: "Preparing", sub: "Your food is being cooked", icon: ChefHat },
  { label: "Out for delivery", sub: "Delivery partner is on the way", icon: Bike },
  { label: "Arriving at the gate", sub: "Meet them at your delivery point", icon: PackageCheck },
];

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<OrderRow | null>(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    getJson<{ order: OrderRow }>(`/api/order/${encodeURIComponent(id)}`).then((r) => setOrder(r.order)).catch(() => setOrder(null));
  }, [id]);
  useEffect(() => {
    // mock tracking timeline (real orders: track_food_order, polled no faster than every 10 s)
    const timers = [2500, 6000, 10000].map((ms, i) => setTimeout(() => setStep(i + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, []);

  if (!order) return <div className="space-y-3 p-5"><Skel className="h-24" /><Skel className="h-48" /></div>;
  const recent = order.status !== "DELIVERED";

  return (
    <div className="px-5 pb-6 pt-6">
      <div className="flex flex-col items-center text-center">
        <div className="grid size-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
          <Check className="size-8" strokeWidth={3} />
        </div>
        <h1 className="mt-3 text-xl font-medium text-stone-900">{recent ? "Order placed" : "Delivered"}</h1>
        <p className="mt-0.5 text-sm text-stone-500">{order.restaurantName} · ₹{Math.round(order.toPay)} cash on delivery</p>
        <p className="mt-2 rounded-sm bg-stone-100 px-3 py-1 font-mono text-xs text-stone-600">Order {order.id}{order.simulated ? " · simulated" : ""}</p>
      </div>

      <section className="mt-6 rounded-2xl border bg-white p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Tracking</h2>
          {recent && <span className="text-xs text-stone-500">ETA ~{Math.max(order.etaMinutes - step * 6, 3)} min</span>}
        </div>
        <ol className="mt-3">
          {STEPS.map((s, i) => {
            const done = !recent || i <= step;
            return (
              <li key={s.label} className="relative flex gap-3 pb-4 last:pb-0">
                {i < STEPS.length - 1 && <span className={cn("absolute left-[13px] top-7 h-[calc(100%-20px)] w-0.5", !recent || i < step ? "bg-emerald-400" : "bg-stone-200")} />}
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-full transition-colors duration-500", done ? "bg-emerald-500 text-white" : "bg-stone-100 text-stone-400")}>
                  <s.icon className="size-3.5" />
                </span>
                <div className="pt-0.5">
                  <div className={cn("text-sm font-medium", done ? "text-stone-900" : "text-stone-400")}>{s.label}</div>
                  <div className="text-xs text-stone-500">{s.sub}</div>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="mt-3 rounded-2xl border bg-white p-4 text-sm">
        {order.items.map((i) => (
          <div key={i.name} className="flex justify-between text-stone-700"><span>{i.name} × {i.quantity}</span><span className="tabular-nums">₹{i.price}</span></div>
        ))}
        <div className="mt-2 flex justify-between border-t pt-2 text-xs text-stone-500">
          <span>~{Math.round(order.proteinG)} g protein (est.)</span>
          {order.discount > 0 && <span className="text-emerald-700">Saved ₹{Math.round(order.discount)}{order.couponCode ? ` with ${order.couponCode}` : ""}</span>}
        </div>
      </section>

      <div className="mt-5 grid grid-cols-2 gap-2">
        <Link href="/today" className={cn(buttonVariants({ variant: "outline" }), "h-11 rounded-2xl")}><House className="size-4" /> Today</Link>
        <Link href="/summary" className={cn(buttonVariants(), "h-11 rounded-2xl")}>This week</Link>
      </div>
    </div>
  );
}
