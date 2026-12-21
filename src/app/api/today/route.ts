import { connection } from "next/server";
import { getToday } from "@/lib/state";
import { withSession } from "@/lib/http/with-session";

export const GET = withSession(async () => {
  await connection();
  const t = getToday();
  if (!t) return Response.json({ today: null });
  return Response.json({ today: t });
});
