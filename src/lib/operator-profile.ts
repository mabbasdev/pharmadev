import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { currentAccess } from "@/lib/auth/access";
import { readProfileImage } from "@/lib/media/profile-images";

export async function readOperator() {
  const access = await currentAccess();
  if (!access || access.role !== "staff" || !access.browserOk || access.revoked || access.suspended) return null;
  const { sql, distributor } = developmentConnection();
  const [row] = await sql`SELECT p.phone,p.title FROM operator_profiles p
    JOIN distributors d ON d.id=p.distributor_id WHERE d.code=${distributor} AND p.profile_id=${access.user.id}`;
  return { name: access.user.name, email: access.user.email, phone: String(row?.phone ?? ""), title: String(row?.title ?? "") };
}

export async function readOperatorHeader() {
  const [profile, photo] = await Promise.all([readOperator(), readProfileImage()]);
  return { name: profile?.name ?? "My Profile", title: profile?.title ?? "", email: profile?.email ?? "", photo };
}
