import { connection } from "next/server";
import { kvGet } from "@/lib/db";
import { REVIEW_KEY } from "@/lib/agent/cart";
import type { CartReview } from "@/lib/agent/events";
import { withSession } from "@/lib/http/with-session";

export const GET = withSession(async () => {
  await connection();
  return Response.json({ review: kvGet<CartReview>(REVIEW_KEY) ?? null });
});
