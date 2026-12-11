import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { currentAccess } from "@/lib/auth/access";
import { readProfileImage } from "@/lib/media/profile-images";

export async function readOperator() {
  const access = await currentAccess();
  if (!access || access.role !== "staff" || !access.browserOk || access.revoked || access.suspended) return null;
  const { sql, distributor } = developmentConnection();
  const [row] = await sql`SELECT coalesce(s.phone,p.phone) AS phone,CASE WHEN s.user_id IS NOT NULL THEN 'Seller' ELSE p.title END AS title FROM distributors d LEFT JOIN operator_profiles p ON p.distributor_id=d.id AND p.profile_id::text=${access.user.id}
    LEFT JOIN pharmadev_sellers s ON s.distributor_id=d.id AND s.user_id=${access.user.id} WHERE d.code=${distributor}`;
  return { name: access.user.name, email: access.user.email, phone: String(row?.phone ?? ""), title: String(row?.title ?? "") };
}

export async function readOperatorHeader() {
  const [profile, photo] = await Promise.all([readOperator(), readProfileImage()]);
  return { name: profile?.name ?? "My Profile", title: profile?.title ?? "", email: profile?.email ?? "", photo };
}
