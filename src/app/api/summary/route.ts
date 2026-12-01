import { connection } from "next/server";
import { getWeeklySummary } from "@/lib/summary";

export async function GET() {
  await connection();
  return Response.json({ summary: getWeeklySummary() });
}
