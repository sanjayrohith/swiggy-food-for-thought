import { connection } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { getProfile } from "@/lib/state";
import { jsonError } from "@/lib/http/stream";
import { withSession } from "@/lib/http/with-session";

const Body = z.object({
  name: z.string().min(1).max(40),
  college: z.string().max(60).default(""),
  hostel: z.string().max(40).default(""),
  deliveryPoint: z.string().max(60).default(""),
  dietType: z.enum(["veg", "egg", "nonveg"]),
  allergies: z.array(z.string().max(30)).max(10).default([]),
  proteinGoal: z.number().int().min(20).max(250),
  calorieGoal: z.number().int().min(1000).max(5000).default(2200),
  dailyBudget: z.number().int().min(0).max(1000),
  dataSource: z.enum(["demo", "swiggy"]).default("demo"),
});

export const GET = withSession(async () => {
  await connection();
  return Response.json({ profile: getProfile() ?? null });
});

export const POST = withSession(async (req: Request) => {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return jsonError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const v = { ...parsed.data, id: 1, createdAt: new Date().toISOString() };
  getDb().insert(schema.profile).values(v).onConflictDoUpdate({ target: schema.profile.id, set: v }).run();
  return Response.json({ profile: getProfile() });
});
