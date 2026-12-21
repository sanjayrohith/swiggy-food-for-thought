"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, FileUp, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScreenHeader, Skel } from "@/components/ui-bits";
import { getJson, sendJson } from "@/lib/client/stream";
import { cn } from "@/lib/utils";

type Meal = "breakfast" | "lunch" | "snacks" | "dinner";
interface Entry { day: string; meal: Meal; dishes: string[] }
interface Nutri { protein: number; kcal: number; confidence: "high" | "low" }

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MEALS: Meal[] = ["breakfast", "lunch", "snacks", "dinner"];
const todayIdx = () => (new Date().getDay() + 6) % 7;

export default function MenuPage() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [nutrition, setNutrition] = useState<Record<string, Nutri>>({});
  const [day, setDay] = useState(DAYS[todayIdx()]);
  const [busy, setBusy] = useState<"parse" | "save" | null>(null);
  const [msg, setMsg] = useState<{ kind: "info" | "warn" | "error"; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [adding, setAdding] = useState<Record<string, string>>({});

  useEffect(() => {
    getJson<{ entries: Entry[]; nutrition: Record<string, Nutri> }>("/api/menu").then((r) => {
      setEntries(r.entries);
      setNutrition(r.nutrition);
    });
  }, []);

  async function parse(file?: File) {
    setBusy("parse");
    setMsg(null);
    try {
      let res: Response;
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        res = await fetch("/api/menu/parse", { method: "POST", body: fd });
      } else {
        res = await fetch("/api/menu/parse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sample: true }) });
      }
      const j = (await res.json()) as { entries?: Entry[]; source?: string; warning?: string; error?: string };
      if (!res.ok || !j.entries) throw new Error(j.error ?? "Parsing failed");
      setEntries(j.entries);
      setDirty(true);
      setMsg(j.warning ? { kind: "warn", text: j.warning } : { kind: "info", text: `Parsed ${j.entries.length} meals with Claude vision. Check the dishes and fix anything wrong.` });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : "Parsing failed" });
    } finally {
      setBusy(null);
    }
  }

  function update(meal: Meal, fn: (d: string[]) => string[]) {
    setEntries((prev) => {
      const list = prev ? prev.slice() : [];
      const i = list.findIndex((e) => e.day === day && e.meal === meal);
      if (i >= 0) list[i] = { ...list[i], dishes: fn(list[i].dishes) };
      else list.push({ day, meal, dishes: fn([]) });
      return list;
    });
    setDirty(true);
  }

  async function save() {
    if (!entries) return;
    setBusy("save");
    try {
      const r = await sendJson<{ saved: number; lowConfidence: string[] }>("/api/menu", entries, "PUT");
      const fresh = await getJson<{ entries: Entry[]; nutrition: Record<string, Nutri> }>("/api/menu");
      setNutrition(fresh.nutrition);
      setDirty(false);
      router.push("/today");
      if (r.lowConfidence.length) console.info("low-confidence dishes", r.lowConfidence);
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? e.message : "Couldn't save" });
      setBusy(null);
    }
  }

  const has = entries && entries.length > 0;

  return (
    <div className="pb-28">
      <ScreenHeader title="Mess menu" subtitle="Upload this week's menu once. MessMate maps each dish to estimated macros." />

      <div className="mx-5 rounded-2xl border bg-white p-3">
        <div className="flex gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/samples/mess-menu.jpg" alt="Sample hostel mess menu" width={88} height={88} className="size-[88px] shrink-0 rounded-xl border object-cover object-top" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-stone-900">Photo or PDF of the notice board</p>
            <p className="mt-0.5 text-xs text-stone-500">Claude reads it into a day × meal grid you can edit.</p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={() => fileRef.current?.click()} disabled={busy !== null} className="rounded-md">
                <FileUp className="size-3.5" /> Upload
              </Button>
              <Button size="sm" variant="outline" onClick={() => parse()} disabled={busy !== null} className="rounded-md">
                <Sparkles className="size-3.5" /> Use sample
              </Button>
            </div>
          </div>
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && parse(e.target.files[0])} />
      </div>

      {msg && (
        <div className={cn("mx-5 mt-3 flex gap-2 rounded-xl p-3 text-xs", msg.kind === "error" ? "bg-red-50 text-red-800" : msg.kind === "warn" ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800")}>
          <CircleAlert className="mt-px size-3.5 shrink-0" />
          {msg.text}
        </div>
      )}

      {busy === "parse" ? (
        <div className="space-y-3 px-5 pt-4">
          <p className="flex items-center gap-2 text-xs text-stone-500"><Loader2 className="size-3.5 animate-spin" /> Reading the menu…</p>
          <Skel className="h-9" />
          <Skel className="h-24" />
          <Skel className="h-24" />
        </div>
      ) : entries === null ? (
        <div className="space-y-3 px-5 pt-4"><Skel className="h-9" /><Skel className="h-24" /></div>
      ) : (
        <>
          <div className="mt-4 flex gap-1 overflow-x-auto px-5 scrollbar-thin">
            {DAYS.map((d, i) => (
              <button key={d} onClick={() => setDay(d)} className={cn("shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors", d === day ? "bg-stone-900 text-white" : "bg-white text-stone-600 border")}>
                {d}
                {i === todayIdx() && <span className="ml-1 text-[11px] opacity-70">today</span>}
              </button>
            ))}
          </div>

          {!has && <p className="px-5 pt-6 text-center text-sm text-stone-500">No menu yet. Upload a photo or try the sample.</p>}

          {has && (
            <div className="space-y-3 px-5 pt-3">
              {MEALS.map((meal) => {
                const dishes = entries.find((e) => e.day === day && e.meal === meal)?.dishes ?? [];
                const key = `${day}-${meal}`;
                return (
                  <section key={meal} className="rounded-2xl border bg-white p-3">
                    <h3 className="text-xs font-medium capitalize text-stone-500">{meal}</h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {dishes.map((d, i) => {
                        const n = nutrition[d];
                        return (
                          <span key={`${d}-${i}`} className="group inline-flex items-center gap-1 rounded-md border bg-stone-50 py-1 pl-3 pr-1 text-xs text-stone-800">
                            {d}
                            {n && <span className={cn("tabular-nums", n.confidence === "low" ? "text-amber-600" : "text-stone-400")} title={n.confidence === "low" ? "Low-confidence estimate" : "IFCT/INDB-based estimate"}>{Math.round(n.protein)}g</span>}
                            <button onClick={() => update(meal, (ds) => ds.filter((_, j) => j !== i))} className="rounded p-0.5 text-stone-400 hover:bg-stone-200 hover:text-stone-700" aria-label={`Remove ${d}`}>
                              <X className="size-3" />
                            </button>
                          </span>
                        );
                      })}
                      <form
                        className="inline-flex"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const v = (adding[key] ?? "").trim();
                          if (v) update(meal, (ds) => [...ds, v]);
                          setAdding((a) => ({ ...a, [key]: "" }));
                        }}
                      >
                        <input value={adding[key] ?? ""} onChange={(e) => setAdding((a) => ({ ...a, [key]: e.target.value }))} placeholder="Add dish" className="w-24 rounded-md border border-dashed bg-transparent px-2 py-1 text-xs outline-none focus:border-stone-400" />
                        <button type="submit" className="sr-only">add</button>
                      </form>
                    </div>
                  </section>
                );
              })}
              <p className="text-[11px] text-stone-500">Grams = estimated protein per serving (approx., based on IFCT 2017 / INDB values). Amber = low-confidence estimate.</p>
            </div>
          )}
        </>
      )}

      {has && (
        <div className="sticky bottom-0 mt-4 bg-gradient-to-t from-background via-background to-transparent px-5 pb-4 pt-6">
          <Button variant="brand" onClick={save} disabled={busy !== null} className="h-12 w-full rounded-2xl text-base">
            {busy === "save" && <Loader2 className="size-4 animate-spin" />}
            {dirty ? "Save menu & go to Today" : "Go to Today"}
          </Button>
        </div>
      )}
    </div>
  );
}
