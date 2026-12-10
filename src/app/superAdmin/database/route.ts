import { currentAdmin } from "@/lib/auth/access";
import { NextRequest, NextResponse } from "next/server";
import { authorizeQaTool, qaOperations, qaToolsConfigured, runQaTool, type QaOperation } from "@/lib/db/qa-tools";

export const runtime = "nodejs";

const headers = { "Cache-Control": "no-store" };
const reply = (message: string, status: number) => NextResponse.json({ message }, { status, headers });

export async function POST(request: NextRequest) {
  if (!await currentAdmin() || !qaToolsConfigured()) return reply("QA database tools are unavailable.", 404);
  if (request.headers.get("origin") !== request.nextUrl.origin) return reply("Request rejected.", 403);

  const form = await request.json().catch(() => null);
  const env = authorizeQaTool(form?.key);
  if (!env) return reply("The QA maintenance key is incorrect.", 403);
  const operation = qaOperations.find((entry) => entry === form?.operation) as QaOperation | undefined;
  if (!operation) return reply("Choose a database operation.", 400);
  if (operation === "reset" && form?.confirmation !== "RESET PHARMADEV QA")
    return reply("Type RESET PHARMADEV QA to confirm.", 400);

  try {
    const backup = await runQaTool(operation, env, request.signal);
    if (backup) return new NextResponse(new Uint8Array(backup), { headers: {
      ...headers, "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="pharmadev-qa-${new Date().toISOString().slice(0, 10)}.dump"`,
    } });
    return reply("QA database operation completed.", 200);
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "ENOENT")
      return reply("Install PostgreSQL client tools and restart the app so they are on PATH.", 503);
    return reply(operation === "backup"
      ? "Backup failed or exceeded the download limit. Check the QA connection and pg_dump version."
      : "The script did not report success. Check the QA workspace, migration and seed order, then verify the database before retrying.", 409);
  }
}
