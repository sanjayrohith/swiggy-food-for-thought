"use client";

import { useEffect, useRef, useState } from "react";
import { Ban, ChevronRight, CircleCheck, CircleX, Loader2, Lock, PanelRightClose, PanelRightOpen, ShieldCheck, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TraceEvent } from "@/lib/agent/events";
import { useApp } from "./app-state";
import { ModeBadge } from "./mode-badge";

const ACTOR_LABEL: Record<TraceEvent["actor"], string> = { agent: "agent", orchestrator: "orchestrator", "order-gate": "order gate" };

function JsonView({ value }: { value: unknown }) {
  const text = JSON.stringify(value, null, 2);
  return (
    <pre className="max-h-48 overflow-auto rounded-md bg-stone-950 px-3 py-2 font-mono text-[11px] leading-relaxed text-stone-200 scrollbar-thin">
      {text.split("\n").map((line, i) => {
        const m = line.match(/^(\s*)"([^"]+)":\s?(.*)$/);
        if (!m) return <div key={i}>{line}</div>;
        return (
          <div key={i}>
            {m[1]}
            <span className="text-amber-200">&quot;{m[2]}&quot;</span>: <span className="text-emerald-300">{m[3]}</span>
          </div>
        );
      })}
    </pre>
  );
}

function TraceCard({ t, defaultOpen }: { t: TraceEvent; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const passed = t.verdict.checks.filter((c) => c.passed).length;
  const icon =
    t.status === "running" ? <Loader2 className="size-4 animate-spin text-brand" /> :
    t.status === "ok" ? <CircleCheck className="size-4 text-emerald-600" /> :
    t.status === "blocked" ? <Ban className="size-4 text-red-600" /> :
    <CircleX className="size-4 text-red-500" />;
  return (
    <li className={cn("rounded-xl border bg-white transition-colors", t.status === "blocked" && "border-red-200 bg-red-50/50", t.status === "running" && "border-stone-300")}>
      <button className="flex w-full items-center gap-2 px-3 py-2.5 text-left" onClick={() => setOpen((v) => !v)}>
        {icon}
        <span className="font-mono text-[13px] font-medium text-stone-900">{t.tool}</span>
        <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-500">{ACTOR_LABEL[t.actor]}</span>
        <span className="ml-auto font-mono text-[11px] tabular-nums text-stone-500">{t.status === "running" ? "…" : `${t.latencyMs ?? 0} ms`}</span>
        <ChevronRight className={cn("size-3.5 text-stone-400 transition-transform", open && "rotate-90")} />
      </button>
      {t.summary && <p className={cn("-mt-1 px-3 pb-2 pl-9 text-xs", t.status === "blocked" || t.status === "error" ? "text-red-700" : "text-stone-600")}>{t.summary}</p>}
      <div className="flex items-center gap-1.5 border-t border-dashed px-3 py-1.5 pl-9 text-[11px]">
        {t.verdict.allowed ? <ShieldCheck className="size-3.5 text-emerald-600" /> : <Ban className="size-3.5 text-red-600" />}
        <span className={t.verdict.allowed ? "text-emerald-700" : "font-medium text-red-700"}>
          {t.verdict.allowed ? "Guardrails passed" : "Blocked by guardrail"} · {passed}/{t.verdict.checks.length}
        </span>
      </div>
      {open && (
        <div className="space-y-2 border-t px-3 py-2.5">
          <ul className="space-y-0.5">
            {t.verdict.checks.map((c) => (
              <li key={c.id} className="flex items-start gap-1.5 text-[11px]">
                {c.passed ? <CircleCheck className="mt-px size-3 shrink-0 text-emerald-600" /> : <Ban className="mt-px size-3 shrink-0 text-red-600" />}
                <span className={c.passed ? "text-stone-600" : "text-red-700"}>
                  {c.label}
                  {c.detail && <span className="text-stone-400"> — {c.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
          <JsonView value={t.args} />
        </div>
      )}
    </li>
  );
}

export function TracePanel() {
  const { traces, clearTraces, tracePanelOpen, setTracePanelOpen } = useApp();
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [traces.length]);

  if (!tracePanelOpen) {
    return (
      <button onClick={() => setTracePanelOpen(true)} className="flex h-full w-11 flex-col items-center gap-3 rounded-2xl border bg-white py-4 text-stone-500 shadow-sm hover:text-stone-900" aria-label="Open MCP trace">
        <PanelRightOpen className="size-4" />
        <span className="font-mono text-[11px] [writing-mode:vertical-rl]">MCP Trace · {traces.length}</span>
      </button>
    );
  }

  const done = traces.filter((t) => t.status !== "running");
  const avg = done.length ? Math.round(done.reduce((s, t) => s + (t.latencyMs ?? 0), 0) / done.length) : 0;
  const blocked = traces.filter((t) => t.status === "blocked").length;

  return (
    <aside className="flex h-full w-[420px] flex-col overflow-hidden rounded-2xl border bg-stone-50 shadow-sm">
      <header className="flex items-center gap-2 border-b bg-white px-4 py-3">
        <div>
          <h2 className="text-sm font-medium text-stone-900">MCP Trace</h2>
          <p className="text-[11px] text-stone-500">Every Swiggy Food MCP call, checked before it runs</p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <ModeBadge compact />
          <button onClick={clearTraces} className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700" aria-label="Clear trace">
            <Trash2 className="size-4" />
          </button>
          <button onClick={() => setTracePanelOpen(false)} className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700" aria-label="Collapse trace">
            <PanelRightClose className="size-4" />
          </button>
        </div>
      </header>

      <div className="grid grid-cols-3 border-b bg-white text-center">
        {[
          ["Calls", String(traces.length)],
          ["Avg latency", `${avg} ms`],
          ["Blocked", String(blocked)],
        ].map(([k, v]) => (
          <div key={k} className="px-2 py-2">
            <div className="font-mono text-sm font-medium tabular-nums text-stone-900">{v}</div>
            <div className="text-[11px] text-stone-500">{k}</div>
          </div>
        ))}
      </div>

      <ol ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-3 scrollbar-thin">
        {traces.length === 0 && (
          <li className="rounded-xl border border-dashed bg-white p-6 text-center text-xs text-stone-500">
            Tool calls will stream here when you ask MessMate for food.
          </li>
        )}
        {traces.map((t, i) => (
          <TraceCard key={t.id} t={t} defaultOpen={i === traces.length - 1 && t.tool === "update_food_cart"} />
        ))}
      </ol>

      <footer className="flex items-center gap-2 border-t bg-white px-4 py-2.5 text-[11px] text-stone-500">
        <Lock className="size-3.5 text-stone-400" />
        <span>
          <span className="font-mono">place_food_order</span> is never given to the agent. Orders go through a human confirmation step.
        </span>
      </footer>
    </aside>
  );
}
