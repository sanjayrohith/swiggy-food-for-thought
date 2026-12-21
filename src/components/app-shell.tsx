"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChartNoAxesColumn, House, MessageCircle, Network, RotateCcw, UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/utils";
import { AppStateProvider } from "./app-state";
import { TracePanel } from "./trace-panel";
import { ModeBadge, PoweredBy } from "./mode-badge";
import { Thali } from "./thali";

const WIDE = ["/impact", "/architecture"];
const NO_NAV = ["/onboarding", "/demo", "/"];

const NAV = [
  { href: "/today", label: "Today", icon: House },
  { href: "/chat", label: "Ask", icon: MessageCircle },
  { href: "/menu", label: "Mess menu", icon: UtensilsCrossed },
  { href: "/summary", label: "Week", icon: CalendarDays },
];

function Clock() {
  const [t, setT] = useState("");
  useEffect(() => {
    const f = () => setT(new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: false }));
    f();
    const id = setInterval(f, 30_000);
    return () => clearInterval(id);
  }, []);
  return <span className="tabular-nums">{t}</span>;
}

function PresenterLinks() {
  return (
    <nav className="flex items-center gap-1 text-xs">
      {[
        { href: "/today", label: "App", icon: House },
        { href: "/impact", label: "For Swiggy", icon: ChartNoAxesColumn },
        { href: "/architecture", label: "Architecture", icon: Network },
        { href: "/demo", label: "Reset demo", icon: RotateCcw },
      ].map((l) => (
        <Link key={l.href} href={l.href} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-stone-600 transition-colors hover:bg-white hover:text-stone-900">
          <l.icon className="size-3.5" />
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

function Wordmark() {
  return (
    <Link href="/today" className="flex items-center gap-2">
      <Thali meals={["ate", "ate", "ate", "ate"]} size={22} className="text-brand" title="MessMate" />
      <span className="text-[15px] font-medium text-stone-900">MessMate</span>
    </Link>
  );
}

function PhoneScreen({ children, path }: { children: ReactNode; path: string }) {
  const showNav = !NO_NAV.includes(path);
  const mainRef = useRef<HTMLElement>(null);
  // Next keeps the scroll offset when the new page is still in view, so a long chat would open /confirm
  // halfway down. Layout effect: runs before a page's own effects, so chat can still scroll to its end.
  useLayoutEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [path]);
  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex shrink-0 items-center justify-between px-6 pb-1 pt-3 text-[12px] font-medium text-stone-900 max-lg:hidden">
        <Clock />
        <span className="h-5 w-24 rounded-full bg-stone-900" />
        <span className="text-[11px] text-stone-500">5G</span>
      </div>
      <main ref={mainRef} className="relative flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin">{children}</main>
      {showNav && (
        <nav className="grid shrink-0 grid-cols-4 border-t bg-white px-2 pb-4 pt-2">
          {NAV.map((n) => {
            const active = path.startsWith(n.href) || (n.href === "/chat" && (path.startsWith("/confirm") || path.startsWith("/order")));
            return (
              <Link key={n.href} href={n.href} className={cn("flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] font-medium", active ? "text-stone-900" : "text-stone-400 hover:text-stone-700")}>
                <n.icon className="size-5" strokeWidth={active ? 2 : 1.5} />
                {n.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const wide = WIDE.some((w) => path.startsWith(w));
  return (
    <AppStateProvider>
      {wide ? (
        <div className="min-h-screen bg-stone-100">
          <header className="sticky top-0 z-10 flex items-center gap-4 border-b bg-stone-100/90 px-6 py-3 backdrop-blur">
            <Wordmark />
            <PresenterLinks />
            <div className="ml-auto flex items-center gap-3">
              <ModeBadge />
              <PoweredBy />
            </div>
          </header>
          <div className="mx-auto max-w-6xl px-6 py-8">{children}</div>
        </div>
      ) : (
        <div className="h-screen bg-stone-100 max-lg:bg-background">
          <div className="flex h-full flex-col max-lg:block">
            <header className="flex shrink-0 items-center gap-4 px-6 py-3 max-lg:hidden">
              <Wordmark />
              <PresenterLinks />
              <div className="ml-auto flex items-center gap-3">
                <ModeBadge />
                <PoweredBy />
              </div>
            </header>
            <div className="flex min-h-0 flex-1 items-stretch justify-center gap-6 px-6 pb-6 max-lg:h-full max-lg:p-0">
              <div className="h-full max-h-[880px] w-[400px] shrink-0 overflow-hidden rounded-[48px] border-[10px] border-stone-900 bg-stone-900 shadow-2xl max-lg:max-h-none max-lg:w-full max-lg:rounded-none max-lg:border-0">
                <div className="h-full overflow-hidden rounded-[38px] max-lg:rounded-none">
                  <PhoneScreen path={path}>{children}</PhoneScreen>
                </div>
              </div>
              <div className="h-full max-h-[880px] max-lg:hidden">
                <TracePanel />
              </div>
            </div>
          </div>
        </div>
      )}
    </AppStateProvider>
  );
}
