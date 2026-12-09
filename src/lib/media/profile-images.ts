import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";
import { developmentConnection, isDevelopment } from "@/lib/db/development";

export const profileImageCookie = "pharmadev-operator";

export async function currentImageProfile() {
  const store = await cookies();
  const parsed = z.uuid().safeParse(store.get(profileImageCookie)?.value ?? store.get("pharmadev-profile-image")?.value);
  return { store, profileId: parsed.success ? parsed.data : null };
}

export async function readProfileImage() {
  if (!isDevelopment()) return null;
  const { profileId } = await currentImageProfile();
  if (!profileId) return null;
  const { sql, distributor } = developmentConnection();
  const [image] = await sql`
    SELECT i.url FROM profile_images i JOIN distributors d ON d.id = i.distributor_id
    WHERE d.code = ${distributor} AND i.profile_id = ${profileId}
  `;
  return image ? image.url as string : null;
}
