import { placeOrder } from "@/lib/order/place";
import { jsonError } from "@/lib/http/stream";
import { withSession } from "@/lib/http/with-session";

export const POST = withSession(async (req: Request) => {
  const { reviewId, confirmText } = (await req.json()) as { reviewId?: string; confirmText?: string };
  if (!reviewId) return jsonError("reviewId required");
  const r = await placeOrder(reviewId, confirmText);
  return Response.json(r, { status: r.ok ? 200 : 409 });
});
