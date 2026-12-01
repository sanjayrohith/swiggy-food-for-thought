import { connection } from "next/server";
import { getToday } from "@/lib/state";

export async function GET() {
  await connection();
  const t = getToday();
  if (!t) return Response.json({ today: null });
  return Response.json({ today: t });
}
