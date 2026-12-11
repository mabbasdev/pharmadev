import { isStaff,readAccess } from "@/lib/auth/access";
import { deliverAlertDigest } from "@/lib/inventory/deliver-alert-digest";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site ? site !== "same-origin" : request.headers.get("origin") !== new URL(request.url).origin) {
    return new Response(null, { status: 403 });
  }

  try {
    if(!isStaff(await readAccess(request.headers)))return new Response(null,{status:403});
    const result = await deliverAlertDigest();
    return new Response(null, { status: result.ok ? 204 : result.status });
  } catch {
    console.error("Inventory alert digest check failed.");
    return new Response(null, { status: 500 });
  }
}
