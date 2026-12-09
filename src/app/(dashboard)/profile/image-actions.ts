"use server";

import { validPhone } from "@/lib/phone";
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
    if (routeFeatureState("/settings/profile", (await readFeatureSettings()).policies) !== "available") return { error: "Contact your administrator for profile access." };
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
    if (!store.has(profileImageCookie)) store.set(profileImageCookie, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
    revalidatePath("/", "layout");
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
    if (routeFeatureState("/settings/profile", (await readFeatureSettings()).policies) !== "available") return "Contact your administrator for profile access.";
    const { profileId } = await currentImageProfile();
    if (!profileId) return null;
    const { sql, distributor } = developmentConnection();
    await sql`
      DELETE FROM profile_images i USING distributors d
      WHERE i.distributor_id = d.id AND d.code = ${distributor} AND i.profile_id = ${profileId}
    `;
    revalidatePath("/", "layout");
    return null;
  } catch {
    return "Could not remove the profile photo.";
  }
}

export async function saveOperator(form: FormData) {
  if (!isDevelopment()) return "Profile settings are unavailable.";
  const values = ["name","email","phone","title"].map(key=>String(form.get(key)??"").trim());
  const [name,email,phone,title] = values;
  if (!name || name.length>160 || email.length>160 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    || phone.length>30 || (phone&&!validPhone(phone)) || title.length>100) return "Check the name and contact details. Phone numbers need 7 to 15 digits.";
  try {
    if (routeFeatureState("/settings/profile",(await readFeatureSettings()).policies)!=="available") return "Profile settings are unavailable.";
    const {store,profileId}=await currentImageProfile();
    const id=profileId??randomUUID();
    const {sql,distributor}=developmentConnection();
    await sql`INSERT INTO operator_profiles(distributor_id,profile_id,name,email,phone,title)
      SELECT id,${id},${name},${email},${phone},${title} FROM distributors WHERE code=${distributor}
      ON CONFLICT(distributor_id,profile_id) DO UPDATE SET name=excluded.name,email=excluded.email,phone=excluded.phone,title=excluded.title`;
    if (!store.has(profileImageCookie)) store.set(profileImageCookie,id,{httpOnly:true,sameSite:"lax",path:"/",maxAge:31536000});
    revalidatePath("/", "layout");
    return null;
  } catch { return "Could not save the profile."; }
}
