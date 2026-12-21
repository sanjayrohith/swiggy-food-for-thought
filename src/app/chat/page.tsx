"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, Bike, CircleAlert, Leaf, Loader2, RefreshCw, RotateCcw, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skel } from "@/components/ui-bits";
import { useApp, type ChatTurn } from "@/components/app-state";
import { streamPost } from "@/lib/client/stream";
import { cn } from "@/lib/utils";
import type { MealOption, StreamEvent } from "@/lib/agent/events";

const SUGGESTIONS = ["Something filling under 150, I skipped dinner", "High protein snack under 100", "Veg option under 200 after the gym"];

const uid = () => Math.random().toString(36).slice(2);

function OptionCard({ o, onPick, disabled, picking }: { o: MealOption; onPick: () => void; disabled: boolean; picking: boolean }) {
  return (
    <article className={cn("rounded-2xl border bg-white p-4 transition-shadow duration-150", picking && "ring-2 ring-stone-300")}>
      <div className="flex items-start gap-3">
        <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-medium", o.rank === 1 ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-600")}>{o.rank}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium leading-snug text-stone-900">{o.name}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
            <span className="flex items-center gap-1">
              <span className={cn("inline-block size-2.5 rounded-[3px] border", o.isVeg ? "border-emerald-600 bg-emerald-500/20" : "border-red-600 bg-red-500/20")} />
              {o.restaurantName}
            </span>
            {o.rating ? <span className="flex items-center gap-0.5"><Star className="size-3.5 text-stone-400" strokeWidth={1.5} />{o.rating}</span> : null}
            <span className="flex items-center gap-0.5"><Bike className="size-3.5 text-stone-400" strokeWidth={1.5} />{o.etaMinutes} min</span>
          </p>
        </div>
        <div className="text-right">
          <div className="text-base font-medium tabular-nums text-stone-900">₹{o.price}</div>
          <div className="text-[11px] text-stone-400">item price</div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-stone-50 p-2 text-center">
        <div><div className="text-sm font-medium tabular-nums text-stone-900">{o.macros.protein}g</div><div className="text-[11px] text-stone-500">protein</div></div>
        <div><div className="text-sm font-medium tabular-nums">{o.macros.kcal}</div><div className="text-[11px] text-stone-500">kcal</div></div>
        <div><div className="text-sm font-medium tabular-nums">{o.proteinPerRupee}g</div><div className="text-[11px] text-stone-500">per ₹100</div></div>
        <div><div className="text-sm font-medium tabular-nums">{o.macros.carbs}/{o.macros.fat}</div><div className="text-[11px] text-stone-500">C/F g</div></div>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-stone-600">{o.why}</p>
      <div className="mt-2.5 flex items-center justify-between">
        <span className="flex items-center gap-1 text-[11px] text-stone-400">
          {o.healthy && <><Leaf className="size-3.5" strokeWidth={1.5} /><span>High-protein pick</span> · </>}macros estimated
        </span>
        <Button size="sm" onClick={onPick} disabled={disabled} className="rounded-md">
          {picking ? <Loader2 className="size-3.5 animate-spin" /> : null}
          {picking ? "Building cart" : "Pick this"}
        </Button>
      </div>
    </article>
  );
}

export default function Chat() {
  const router = useRouter();
  const { chat, setChat, upsertTrace, clearTraces, setMode, status } = useApp();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<"search" | "cart" | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [switchAsk, setSwitchAsk] = useState<{ id: string; from: string; to: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const autoSent = useRef(false);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat, busy]);

  const push = useCallback((t: Omit<ChatTurn, "id">) => setChat((p) => [...p, { ...t, id: uid() }]), [setChat]);

  const handle = useCallback(
    (e: StreamEvent) => {
      if (e.type === "trace") upsertTrace(e.event);
      else if (e.type === "status") push({ role: "status", text: e.text });
      else if (e.type === "assistant") push({ role: "assistant", text: e.text });
      else if (e.type === "options")
        push({ role: "assistant", text: `Here are ${e.options.length} options for your ${e.gap.proteinGap} g gap within ₹${e.gap.effectiveBudget}${e.planner === "claude" ? "" : " (ranked by MessMate)"}:`, options: e.options });
      else if (e.type === "error") push({ role: "error", text: e.message, canFallback: e.canFallback });
    },
    [push, upsertTrace],
  );

  const send = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || busy) return;
      setInput("");
      push({ role: "user", text: q });
      setBusy("search");
      await streamPost("/api/agent/search", { text: q }, handle);
      setBusy(null);
    },
    [busy, handle, push],
  );

  const pick = useCallback(
    async (id: string, allowSwitch = false) => {
      setBusy("cart");
      setPicking(id);
      setSwitchAsk(null);
      let reviewed = false;
      await streamPost("/api/agent/cart", { menuItemId: id, allowSwitch }, (e) => {
        if (e.type === "review") reviewed = true;
        if (e.type === "confirm_switch") setSwitchAsk({ id, from: e.currentRestaurant, to: e.newRestaurant });
        handle(e);
      });
      setBusy(null);
      setPicking(null);
      if (reviewed) router.push("/confirm");
    },
    [handle, router],
  );

  useEffect(() => {
    if (autoSent.current) return;
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) {
      autoSent.current = true;
      window.history.replaceState(null, "", "/chat");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- auto-sends the ?q= prompt from the dashboard once on mount
      void send(q);
    }
  }, [send]);

  async function fallback() {
    await setMode("mock");
    const lastUser = [...chat].reverse().find((t) => t.role === "user");
    push({ role: "status", text: "Switched to recorded Swiggy data." });
    if (lastUser) void send(lastUser.text);
  }

  const lastStatusId = [...chat].reverse().find((t) => t.role === "status")?.id;

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-background/95 px-5 py-3 backdrop-blur">
        <div>
          <h1 className="text-base font-medium text-stone-900">Fill my gap</h1>
          <p className="text-[11px] text-stone-500">{status?.claude ? `Claude · ${status.claude}` : "Rule-based planner"} · Swiggy Food MCP{status?.mode === "live" ? "" : " (mock)"}</p>
        </div>
        <button onClick={() => { setChat(() => []); clearTraces(); }} className="rounded-full p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700" aria-label="New conversation">
          <RotateCcw className="size-4" />
        </button>
      </header>

      <div className="flex-1 space-y-3 px-4 py-4">
        {chat.length === 0 && !busy && (
          <div className="space-y-3 pt-4">
            <p className="px-1 text-sm text-stone-600">Tell me what you feel like. I know what you ate in the mess today, your protein goal and what&apos;s left in your budget.</p>
            <div className="flex flex-col gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-xl border bg-white px-4 py-2.5 text-left text-sm text-stone-700 transition-colors hover:border-stone-400">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {chat.map((t) => {
          if (t.role === "user")
            return <div key={t.id} className="ml-10 rounded-2xl rounded-br-md bg-stone-900 px-4 py-2.5 text-sm text-white">{t.text}</div>;
          if (t.role === "status")
            return (
              <div key={t.id} className="flex items-center gap-2 px-1 text-xs text-stone-500">
                {busy && t.id === lastStatusId ? <Loader2 className="size-3.5 animate-spin text-brand" /> : <span className="size-1.5 rounded-full bg-stone-300" />}
                {t.text}
              </div>
            );
          if (t.role === "error")
            return (
              <div key={t.id} className="rounded-2xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
                <div className="flex gap-2"><CircleAlert className="mt-0.5 size-4 shrink-0" />{t.text}</div>
                {t.canFallback && (
                  <Button size="sm" variant="outline" onClick={fallback} className="mt-2 rounded-md bg-white">
                    <RefreshCw className="size-3.5" /> Switch to recorded data
                  </Button>
                )}
              </div>
            );
          return (
            <div key={t.id} className="space-y-2.5">
              <p className="mr-8 rounded-2xl rounded-bl-md bg-white px-4 py-2.5 text-sm text-stone-800 ring-1 ring-stone-200">{t.text}</p>
              {t.options?.map((o) => (
                <OptionCard key={o.menu_item_id} o={o} onPick={() => pick(o.menu_item_id)} disabled={busy !== null} picking={picking === o.menu_item_id} />
              ))}
            </div>
          );
        })}

        {switchAsk && (
          <div className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200">
            Your Swiggy cart has items from <b>{switchAsk.from}</b>. Adding from <b>{switchAsk.to}</b> will empty it (one restaurant per cart).
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={() => pick(switchAsk.id, true)} className="rounded-md">Replace cart</Button>
              <Button size="sm" variant="outline" onClick={() => setSwitchAsk(null)} className="rounded-md bg-white">Keep it</Button>
            </div>
          </div>
        )}

        {busy === "search" && (
          <div className="space-y-2.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="rounded-2xl border bg-white p-4">
                <div className="flex gap-3"><Skel className="size-6 rounded-full" /><div className="flex-1 space-y-1.5"><Skel className="h-4 w-3/4" /><Skel className="h-3 w-1/2" /></div><Skel className="h-5 w-10" /></div>
                <Skel className="mt-3 h-11" />
              </div>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="sticky bottom-0 border-t bg-background/95 px-4 py-3 backdrop-blur"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <div className="flex items-center gap-2 rounded-2xl border bg-white py-1.5 pl-4 pr-1.5 focus-within:border-stone-400">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. something filling under 150" className="flex-1 bg-transparent text-sm outline-none placeholder:text-stone-400" disabled={busy !== null} />
          <button type="submit" disabled={!input.trim() || busy !== null} className="grid size-8 place-items-center rounded-lg bg-brand text-white transition-colors hover:bg-brand/90 disabled:opacity-40" aria-label="Send">
            <ArrowUp className="size-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
