import { connection } from "next/server";
import { getWeeklySummary } from "@/lib/summary";
import { withSession } from "@/lib/http/with-session";

export const GET = withSession(async () => {
  await connection();
  return Response.json({ summary: getWeeklySummary() });
});
