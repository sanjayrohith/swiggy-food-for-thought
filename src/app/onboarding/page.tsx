"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Link2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApp } from "@/components/app-state";
import { PoweredBy } from "@/components/mode-badge";
import { Thali } from "@/components/thali";
import { getJson, sendJson } from "@/lib/client/stream";
import { cn } from "@/lib/utils";
import type { Profile } from "@/lib/db/schema";

const ALLERGENS = ["peanut", "dairy", "egg", "gluten", "soy", "shellfish", "fish", "nuts"];
const DIETS = [
  { v: "veg", label: "Veg" },
  { v: "egg", label: "Egg + veg" },
  { v: "nonveg", label: "Non-veg" },
] as const;

type Form = Pick<Profile, "name" | "college" | "hostel" | "deliveryPoint" | "dietType" | "allergies" | "proteinGoal" | "dailyBudget">;

const DEFAULTS: Form = { name: "", college: "", hostel: "", deliveryPoint: "", dietType: "nonveg", allergies: [], proteinGoal: 90, dailyBudget: 200 };

export default function Onboarding() {
  const router = useRouter();
  const { status, refreshStatus, setMode } = useApp();
  const hosted = status?.hosted ?? false;
  const [f, setF] = useState<Form>(DEFAULTS);
  const [saving, setSaving] = useState<"demo" | "swiggy" | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<{ profile: Profile | null }>("/api/profile").then(({ profile }) => {
      if (profile) setF({ name: profile.name, college: profile.college, hostel: profile.hostel, deliveryPoint: profile.deliveryPoint, dietType: profile.dietType, allergies: profile.allergies, proteinGoal: profile.proteinGoal, dailyBudget: profile.dailyBudget });
    });
    const q = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads ?swiggy= from the OAuth callback once on mount
    if (q.get("swiggy") === "connected") setNotice({ kind: "ok", text: "Swiggy connected. Live MCP mode is on." });
    if (q.get("swiggy") === "error") setNotice({ kind: "error", text: `Couldn't connect Swiggy: ${q.get("message") ?? "unknown error"}. You can continue with demo data.` });
  }, []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  async function save(source: "demo" | "swiggy") {
    setError(null);
    if (!f.name.trim()) return setError("Add your name first");
    setSaving(source);
    try {
      await sendJson("/api/profile", { ...f, dataSource: source, calorieGoal: f.proteinGoal >= 100 ? 2600 : 2400 });
      if (source === "demo") {
        await setMode("mock");
        await refreshStatus();
        router.push("/menu");
      } else {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- API route that 302s to Swiggy OAuth; needs a full navigation
        window.location.href = "/api/mcp/connect";
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
      setSaving(null);
    }
  }

  return (
    <div className="px-5 pb-8 pt-5">
      <Thali meals={["ate", "ate", "half", "skipped"]} size={28} className="text-brand" title="MessMate" />
      <h1 className="mt-3 text-2xl font-medium text-stone-900">Your mess, your macros, your budget</h1>
      <p className="mt-1 text-sm text-stone-500">Tell us a little so MessMate can fill the gaps the mess leaves.</p>

      {notice && (
        <div className={cn("mt-4 flex gap-2 rounded-xl p-3 text-sm", notice.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>
          {notice.kind === "ok" ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="mt-5 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="name">Name</Label>
          <Input id="name" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Arjun" className="h-10" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="college">College</Label>
            <Input id="college" value={f.college} onChange={(e) => set("college", e.target.value)} placeholder="CIT" className="h-10" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hostel">Hostel</Label>
            <Input id="hostel" value={f.hostel} onChange={(e) => set("hostel", e.target.value)} placeholder="Hostel B" className="h-10" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dp">Delivery point</Label>
          <Input id="dp" value={f.deliveryPoint} onChange={(e) => set("deliveryPoint", e.target.value)} placeholder="Hostel Gate 2" className="h-10" />
        </div>

        <div className="space-y-1.5">
          <Label>Diet</Label>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1">
            {DIETS.map((d) => (
              <button key={d.v} onClick={() => set("dietType", d.v)} className={cn("rounded-lg py-2 text-sm font-medium transition-colors", f.dietType === d.v ? "bg-white text-stone-900 shadow-sm" : "text-stone-500")}>
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Allergies</Label>
          <div className="flex flex-wrap gap-1.5">
            {ALLERGENS.map((a) => {
              const on = f.allergies.includes(a);
              return (
                <button key={a} onClick={() => set("allergies", on ? f.allergies.filter((x) => x !== a) : [...f.allergies, a])} className={cn("rounded-md border px-3 py-1 text-xs capitalize transition-colors", on ? "border-red-300 bg-red-50 text-red-700" : "bg-white text-stone-600")}>
                  {a}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="pg">Protein goal (g/day)</Label>
            <Input id="pg" type="number" inputMode="numeric" value={f.proteinGoal} onChange={(e) => set("proteinGoal", Number(e.target.value))} className="h-10 tabular-nums" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bud">Delivery budget (₹/day)</Label>
            <Input id="bud" type="number" inputMode="numeric" value={f.dailyBudget} onChange={(e) => set("dailyBudget", Number(e.target.value))} className="h-10 tabular-nums" />
          </div>
        </div>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <div className="mt-6 space-y-2">
        {!hosted && <Button variant="brand" onClick={() => save("swiggy")} disabled={saving !== null} className="h-12 w-full rounded-2xl text-base">
          {saving === "swiggy" ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
          {status?.swiggyConnected ? "Swiggy connected · continue" : "Connect Swiggy"}
        </Button>}
        <Button variant={hosted ? "brand" : "outline"} onClick={() => save("demo")} disabled={saving !== null} className={hosted ? "h-12 w-full rounded-2xl text-base" : "h-11 w-full rounded-2xl"}>
          {saving === "demo" && <Loader2 className="size-4 animate-spin" />}
          Use demo data
        </Button>
        <p className="pt-1 text-center text-[11px] leading-relaxed text-stone-500">
          {hosted
            ? "Connecting a Swiggy account is switched off on this public demo. MessMate never places an order without your tap."
            : "Connecting opens Swiggy's sign-in (OAuth 2.1 + PKCE). MessMate never sees your password and never places an order without your tap."}
        </p>
        <div className="text-center">
          <PoweredBy />
        </div>
      </div>
    </div>
  );
}
