import fs from "node:fs/promises";
import path from "node:path";
import { parseMenuFile } from "@/lib/menu";
import { SAMPLE_MENU } from "@/lib/seed";
import { hasClaude } from "@/lib/agent/llm";
import { jsonError } from "@/lib/http/stream";
import { withSession } from "@/lib/http/with-session";

const MAX_BYTES = 15 * 1024 * 1024;

export const POST = withSession(async (req: Request) => {
  try {
    const type = req.headers.get("content-type") ?? "";
    if (type.includes("application/json")) {
      // "Use sample menu": run the real vision parser on the bundled image when Claude is configured.
      if (!hasClaude()) return Response.json({ entries: SAMPLE_MENU.entries, source: "sample", warning: "Sample menu loaded from saved data. Claude vision isn't running in this demo." });
      const bytes = await fs.readFile(path.join(process.cwd(), "public", "samples", "mess-menu.jpg"));
      return Response.json(await parseMenuFile(bytes, "image/jpeg"));
    }
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("Upload an image or PDF");
    if (file.size > MAX_BYTES) return jsonError("File too large (max 15 MB)");
    const mime = file.type || "image/jpeg";
    if (!/^image\/(jpeg|png|webp|gif)$|^application\/pdf$/.test(mime)) return jsonError("Use a JPG, PNG, WEBP or PDF");
    return Response.json(await parseMenuFile(Buffer.from(await file.arrayBuffer()), mime));
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Parsing failed", 502);
  }
});
