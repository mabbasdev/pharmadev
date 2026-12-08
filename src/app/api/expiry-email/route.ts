import { timingSafeEqual } from "node:crypto";
import { deliverAlertDigest } from "@/lib/inventory/deliver-alert-digest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request, secret: string | undefined) {
  if (!secret || secret.length < 24) return false;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function POST(request: Request) {
  if (!authorized(request, process.env.EXPIRY_CRON_SECRET)) return new Response(null, { status: 401 });
  return deliverAlertDigest(new URL(request.url).searchParams.get("test") === "1");
}
