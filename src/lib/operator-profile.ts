import "server-only";
import { developmentConnection, isDevelopment } from "@/lib/db/development";
import { currentImageProfile, readProfileImage } from "@/lib/media/profile-images";

export async function readOperator() {
  if (!isDevelopment()) return null;
  const { profileId } = await currentImageProfile();
  if (!profileId) return null;
  const { sql, distributor } = developmentConnection();
  const [row] = await sql`SELECT p.name,p.email,p.phone,p.title FROM operator_profiles p
    JOIN distributors d ON d.id=p.distributor_id WHERE d.code=${distributor} AND p.profile_id=${profileId}`;
  return row as { name:string; email:string; phone:string; title:string } | undefined ?? null;
}

export async function readOperatorHeader() {
  const [profile, photo] = await Promise.all([readOperator(), readProfileImage()]);
  return { name:profile?.name ?? "My Profile", title:profile?.title ?? "", email:profile?.email ?? "", photo };
}
