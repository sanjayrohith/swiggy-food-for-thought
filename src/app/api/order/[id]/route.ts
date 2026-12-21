import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { withSession } from "@/lib/http/with-session";

export const GET = withSession(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const order = getDb().select().from(schema.orders).where(eq(schema.orders.id, id)).get();
  return order ? Response.json({ order }) : Response.json({ error: "not found" }, { status: 404 });
});
