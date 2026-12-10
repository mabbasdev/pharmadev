import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { requireAdmin } from "@/lib/auth/access";

export async function readClientAccess() {
  await requireAdmin();
  const { sql } = developmentConnection();
  const [settings, staff, browsers, notices, credentials] = await sql.transaction([
    sql`SELECT device_limit AS "deviceLimit",suspended,reason FROM pharmadev_client_access WHERE singleton`,
    sql`SELECT u.id,u.name,u.email,a.revoked_at IS NOT NULL AS revoked
      FROM pharmadev_auth_user u JOIN pharmadev_access_account a ON a.user_id=u.id
      WHERE a.role='staff' ORDER BY u.name,u.email`,
    sql`SELECT fingerprint AS id,label,last_email AS email,revoked_at IS NOT NULL AS revoked
      FROM pharmadev_access_browser ORDER BY last_seen DESC`,
    sql`SELECT n.id,n.title,n.kind,u.email,n.revoked_at IS NOT NULL AS revoked,
      (SELECT count(*)::int FROM pharmadev_admin_notice_ack a WHERE a.notice_id=n.id) AS acknowledgements
      FROM pharmadev_admin_notice n LEFT JOIN pharmadev_auth_user u ON u.id=n.recipient
      ORDER BY n.created_at DESC LIMIT 100`,
    sql`SELECT service,account_label AS account,vault_reference AS vault,encrypted_value IS NOT NULL AS stored
      FROM pharmadev_deployment_credentials`,
  ]);
  const live = {
    neon: Boolean(process.env.DATABASE_URL),
    imagekit: Boolean(process.env.IMAGEKIT_PRIVATE_KEY),
    "better-auth": Boolean(process.env.BETTER_AUTH_SECRET && process.env.BETTER_AUTH_URL),
  };
  return {
    settings: settings[0] as { deviceLimit: number; suspended: boolean; reason: string },
    staff: staff as { id: string; name: string; email: string; revoked: boolean }[],
    browsers: browsers as { id: string; label: string; email: string; revoked: boolean }[],
    notices: notices as { id: string; title: string; kind: string; email: string | null; revoked: boolean; acknowledgements: number }[],
    credentials: (["neon", "imagekit", "better-auth"] as const).map((service) => {
      const row = credentials.find((row) => row.service === service);
      return { service, configured: live[service], account: String(row?.account ?? ""), vault: String(row?.vault ?? ""), stored: Boolean(row?.stored) };
    }),
  };
}
