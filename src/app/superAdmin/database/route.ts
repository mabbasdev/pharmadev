import { currentAdmin } from "@/lib/auth/access";
import { authOrigin } from "@/lib/auth/config";
import { NextRequest, NextResponse } from "next/server";
import { authorizeQaTool, qaToolsConfigured, runDatabaseBackup } from "@/lib/db/qa-tools";
import { readFeatureSettings } from "@/lib/features/settings";

export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };
const reply = (message: string, status: number) => NextResponse.json({ message }, { status, headers });

export async function POST(request: NextRequest) {
  if (!await currentAdmin() || !qaToolsConfigured()) return reply("Local database download is unavailable.", 404);
  if (request.headers.get("origin") !== authOrigin()) return reply("Request rejected.", 403);

  const form = await request.json().catch(() => null);
  const env = authorizeQaTool(form?.key);
  if (!env) return reply("The maintenance key is incorrect.", 403);
  if (form.operation !== "backup") return reply("Use the SQL in the Database help book.", 400);

  try {
    const { distributorName } = await readFeatureSettings();
    const slug = distributorName.normalize("NFKD").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 80) || "client";
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backup = await runDatabaseBackup(env, request.signal);
    return new NextResponse(new Uint8Array(backup), { headers: {
      ...headers, "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="pharmadev-${slug}-${stamp}.dump"`,
    } });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "ENOENT")
      return reply("Install PostgreSQL client tools and add pg_dump to PATH.", 503);
    return reply("Download failed or exceeded 64 MB. Use the terminal backup command in the help book.", 409);
  }
}
