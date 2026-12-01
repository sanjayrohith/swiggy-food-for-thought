import { seedDemoPersona } from "@/lib/seed";

export async function POST() {
  seedDemoPersona();
  return Response.json({ ok: true });
}
