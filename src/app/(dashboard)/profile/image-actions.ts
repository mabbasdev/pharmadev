"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { developmentConnection, isDevelopment } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { currentDistributorId, discardUploads, ImageUploadError, uploadImage, validateImage } from "@/lib/media/imagekit";
import { currentImageProfile, profileImageCookie } from "@/lib/media/profile-images";

export async function saveProfileImage(form: FormData) {
  if (!isDevelopment()) return { error: "Profile photo changes are available in local development." };
  const file = form.get("image");
  if (!(file instanceof File)) return { error: "Choose a profile image." };

  let asset: Awaited<ReturnType<typeof uploadImage>> | undefined;
  try {
    if (routeFeatureState("/profile", (await readFeatureSettings()).policies) !== "available") return { error: "Contact your administrator for profile access." };
    const extension = await validateImage(file);
    const { store, profileId } = await currentImageProfile();
    const id = profileId ?? randomUUID();
    const distributorId = await currentDistributorId();
    const { sql } = developmentConnection();
    asset = await uploadImage(file, extension, `/pharmadev/distributors/${distributorId}/profiles/${id}/avatar`);
    await sql`
      INSERT INTO profile_images (distributor_id, profile_id, imagekit_file_id, url)
      VALUES (${distributorId}, ${id}, ${asset.fileId}, ${asset.url})
      ON CONFLICT (distributor_id, profile_id) DO UPDATE
        SET imagekit_file_id = EXCLUDED.imagekit_file_id, url = EXCLUDED.url
    `;
    if (!profileId) store.set(profileImageCookie, id, { httpOnly: true, sameSite: "lax", path: "/profile", maxAge: 60 * 60 * 24 * 365 });
    revalidatePath("/profile");
    return { url: asset.url };
  } catch (error) {
    if (asset && typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" && /^[0-9A-Z]{5}$/.test(error.code) && !error.code.startsWith("08")) {
      await discardUploads([asset.fileId]);
    }
    return { error: error instanceof ImageUploadError ? error.message : "Could not save the profile photo." };
  }
}

export async function removeProfileImage() {
  if (!isDevelopment()) return "Profile photo changes are available in local development.";
  try {
    if (routeFeatureState("/profile", (await readFeatureSettings()).policies) !== "available") return "Contact your administrator for profile access.";
    const { profileId } = await currentImageProfile();
    if (!profileId) return null;
    const { sql, distributor } = developmentConnection();
    await sql`
      DELETE FROM profile_images i USING distributors d
      WHERE i.distributor_id = d.id AND d.code = ${distributor} AND i.profile_id = ${profileId}
    `;
    revalidatePath("/profile");
    return null;
  } catch {
    return "Could not remove the profile photo.";
  }
}
