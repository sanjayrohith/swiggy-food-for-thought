import { z } from "zod";
import { getToday, isoDate, setMealStatus } from "@/lib/state";
import { jsonError } from "@/lib/http/stream";

const Body = z.object({ meal: z.enum(["breakfast", "lunch", "snacks", "dinner"]), status: z.enum(["pending", "ate", "half", "skipped"]) });

export async function POST(req: Request) {
  const p = Body.safeParse(await req.json());
  if (!p.success) return jsonError("invalid meal/status");
  setMealStatus(isoDate(), p.data.meal, p.data.status);
  return Response.json({ today: getToday() });
}
