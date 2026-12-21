/** Host health check. Deliberately sessionless, so probes never create demo data. */
export async function GET() {
  return Response.json({ ok: true });
}
