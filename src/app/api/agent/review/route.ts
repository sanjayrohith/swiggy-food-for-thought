import { connection } from "next/server";
import { kvGet } from "@/lib/db";
import { REVIEW_KEY } from "@/lib/agent/cart";
import type { CartReview } from "@/lib/agent/events";

export async function GET() {
  await connection();
  return Response.json({ review: kvGet<CartReview>(REVIEW_KEY) ?? null });
}
