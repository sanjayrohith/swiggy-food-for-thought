import { seedDemoPersona } from "@/lib/seed";
import { withSession } from "@/lib/http/with-session";

export const POST = withSession(async () => {
  seedDemoPersona();
  return Response.json({ ok: true });
});
