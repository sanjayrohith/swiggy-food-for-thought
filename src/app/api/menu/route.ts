import { connection } from "next/server";
import { getDb, schema } from "@/lib/db";
import { estimateUnknownDishes, normalizeEntries } from "@/lib/menu";
import { saveMenu } from "@/lib/seed";
import { dishMacros } from "@/lib/state";
import { jsonError } from "@/lib/http/stream";
import { withSession } from "@/lib/http/with-session";

export const GET = withSession(async () => {
  await connection();
  const rows = getDb().select().from(schema.messMenu).all();
  const entries = rows.map((r) => ({ day: r.day, meal: r.meal, dishes: r.dishes }));
  const nutrition = Object.fromEntries(Array.from(new Set(entries.flatMap((e) => e.dishes))).map((d) => [d, dishMacros(d)]));
  return Response.json({ entries, nutrition });
});

export const PUT = withSession(async (req: Request) => {
  const entries = normalizeEntries(await req.json());
  if (entries.length === 0) return jsonError("No valid menu entries");
  saveMenu(entries);
  const unknown = await estimateUnknownDishes(entries);
  return Response.json({ saved: entries.length, lowConfidence: unknown });
});
