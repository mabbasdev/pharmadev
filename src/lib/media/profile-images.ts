import "server-only";

import { currentAccess } from "@/lib/auth/access";
import { developmentConnection, workspaceConfigured } from "@/lib/db/development";

export async function currentImageProfile() {
  const access = await currentAccess();
  return { profileId: access?.role === "staff" && access.browserOk && !access.revoked && !access.suspended ? access.user.id : null };
}

export async function readProfileImage() {
  if (!workspaceConfigured()) return null;
  const { profileId } = await currentImageProfile();
  if (!profileId) return null;
  const { sql, distributor } = developmentConnection();
  const [image] = await sql`
    SELECT i.url FROM profile_images i JOIN distributors d ON d.id = i.distributor_id
    WHERE d.code = ${distributor} AND i.profile_id = ${profileId}
  `;
  return image ? image.url as string : null;
}
