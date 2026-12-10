import { z } from "zod";
import { readAccess } from "@/lib/auth/access";
import { authOrigin } from "@/lib/auth/config";
import { developmentConnection } from "@/lib/db/development";

const headers = { "Cache-Control": "private, no-store" };

async function userId(request: Request) {
  const access = await readAccess(request.headers);
  return access?.role === "staff" && !access.revoked && !access.suspended && access.browserOk ? access.user.id : null;
}

export async function GET(request: Request) {
  const user = await userId(request);
  if (!user) return new Response(null, { status: 403, headers });
  const { sql } = developmentConnection();
  const notices = await sql`
    SELECT n.id,n.title,n.body,n.kind FROM pharmadev_admin_notice n
    WHERE n.revoked_at IS NULL AND (n.recipient IS NULL OR n.recipient=${user}) AND NOT EXISTS
      (SELECT FROM pharmadev_admin_notice_ack a WHERE a.notice_id=n.id AND a.user_id=${user})
    ORDER BY n.created_at DESC LIMIT 20`;
  return Response.json(notices, { headers });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== authOrigin()) return new Response(null, { status: 403, headers });
  const user = await userId(request);
  if (!user) return new Response(null, { status: 403, headers });
  const parsed = z.object({ id: z.uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400, headers });
  const { sql } = developmentConnection();
  await sql`INSERT INTO pharmadev_admin_notice_ack(notice_id,user_id)
    SELECT id,${user} FROM pharmadev_admin_notice WHERE id=${parsed.data.id} AND revoked_at IS NULL
      AND (recipient IS NULL OR recipient=${user}) ON CONFLICT DO NOTHING`;
  return new Response(null, { status: 204, headers });
}
