"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MealOption, TraceEvent } from "@/lib/agent/events";
import { getJson, sendJson } from "@/lib/client/stream";

export interface Status {
  /** public link: private per-visitor demo, mock data only */
  hosted: boolean;
  mode: "live" | "mock";
  label: string;
  swiggyConnected: boolean;
  claude: string | null;
  simulateOrders: boolean;
  onboarded: boolean;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant" | "status" | "error";
  text: string;
  options?: MealOption[];
  canFallback?: boolean;
}

interface Ctx {
  status: Status | null;
  refreshStatus: () => Promise<void>;
  setMode: (m: "live" | "mock") => Promise<void>;
  traces: TraceEvent[];
  upsertTrace: (e: TraceEvent) => void;
  clearTraces: () => void;
  chat: ChatTurn[];
  setChat: (fn: (prev: ChatTurn[]) => ChatTurn[]) => void;
  tracePanelOpen: boolean;
  setTracePanelOpen: (v: boolean) => void;
}

const AppCtx = createContext<Ctx | null>(null);

function load<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const v = sessionStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [traces, setTraces] = useState<TraceEvent[]>([]);
  const [chat, setChatState] = useState<ChatTurn[]>([]);
  const [tracePanelOpen, setTracePanelOpen] = useState(true);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    // hydrate from sessionStorage after mount (avoids SSR mismatch)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from sessionStorage (not available during SSR)
    setTraces(load<TraceEvent[]>("mm:traces", []));
    setChatState(load<ChatTurn[]>("mm:chat", []));
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (hydrated) sessionStorage.setItem("mm:traces", JSON.stringify(traces.slice(-80)));
  }, [traces, hydrated]);
  useEffect(() => {
    if (hydrated) sessionStorage.setItem("mm:chat", JSON.stringify(chat.slice(-40)));
  }, [chat, hydrated]);

  const refreshStatus = useCallback(async () => {
    try {
      setStatus(await getJson<Status>("/api/status"));
    } catch {
      /* keep last */
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the request resolves
    void refreshStatus();
  }, [refreshStatus]);

  const setMode = useCallback(
    async (mode: "live" | "mock") => {
      await sendJson("/api/mode", { mode });
      await refreshStatus();
    },
    [refreshStatus],
  );

  const upsertTrace = useCallback((e: TraceEvent) => {
    setTraces((prev) => {
      const i = prev.findIndex((p) => p.id === e.id);
      if (i < 0) return [...prev, e];
      const next = prev.slice();
      next[i] = e;
      return next;
    });
  }, []);
  const clearTraces = useCallback(() => setTraces([]), []);
  const setChat = useCallback((fn: (prev: ChatTurn[]) => ChatTurn[]) => setChatState(fn), []);

  const value = useMemo(
    () => ({ status, refreshStatus, setMode, traces, upsertTrace, clearTraces, chat, setChat, tracePanelOpen, setTracePanelOpen }),
    [status, refreshStatus, setMode, traces, upsertTrace, clearTraces, chat, setChat, tracePanelOpen],
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
