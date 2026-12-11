"use server";
import { requireWorkspace } from "@/lib/auth/access";

import { validPhone } from "@/lib/phone";
import { revalidatePath } from "next/cache";
import { developmentConnection, workspaceConfigured } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { currentDistributorId, discardUploads, ImageUploadError, uploadImage, validateImage } from "@/lib/media/imagekit";
import { currentImageProfile } from "@/lib/media/profile-images";

export async function saveProfileImage(form: FormData) {
  await requireWorkspace();
  if (!workspaceConfigured()) return { error: "Profile photo settings are unavailable." };
  const file = form.get("image");
  if (!(file instanceof File)) return { error: "Choose a profile image." };

  let asset: Awaited<ReturnType<typeof uploadImage>> | undefined;
  try {
    if (routeFeatureState("/settings/profile", (await readFeatureSettings()).policies) !== "available") return { error: "Contact your administrator for profile access." };
    const extension = await validateImage(file);
    const { profileId: id } = await currentImageProfile();
    if (!id) return { error: "Profile access is unavailable." };
    const distributorId = await currentDistributorId();
    const { sql } = developmentConnection();
    asset = await uploadImage(file, extension, `/pharmadev/distributors/${distributorId}/profiles/${id}/avatar`);
    await sql`
      INSERT INTO profile_images (distributor_id, profile_id, imagekit_file_id, url)
      VALUES (${distributorId}, ${id}, ${asset.fileId}, ${asset.url})
      ON CONFLICT (distributor_id, profile_id) DO UPDATE
        SET imagekit_file_id = EXCLUDED.imagekit_file_id, url = EXCLUDED.url
    `;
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
  await requireWorkspace();
  if (!workspaceConfigured()) return "Profile photo settings are unavailable.";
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
  const {user:{id,name,email},seller} = await requireWorkspace();
  const proposedName=String(form.get("name")??"").trim();
  if(seller&&(!proposedName||proposedName.length>160))return "Enter your full name.";
  const [phone,title] = ["phone","title"].map(key=>String(form.get(key)??"").trim());
  if (phone.length>30 || (phone&&!validPhone(phone)) || title.length>100) return "Check the name and contact details. Phone numbers need 7 to 15 digits.";
  try {
    if (routeFeatureState("/settings/profile",(await readFeatureSettings()).policies)!=="available") return "Profile settings are unavailable.";
    const {sql,distributor}=developmentConnection();
    if(seller){
      const [row]=await sql`WITH profile AS (
        UPDATE pharmadev_sellers p SET phone=${phone} FROM distributors d,pharmadev_access_account a
        WHERE p.user_id=${id} AND d.id=p.distributor_id AND d.code=${distributor} AND p.archived_at IS NULL
          AND a.user_id=p.user_id AND a.revoked_at IS NULL RETURNING p.user_id
      ) UPDATE pharmadev_auth_user u SET name=${proposedName},"updatedAt"=now()
      FROM profile WHERE profile.user_id=u.id RETURNING u.id`;
      if(!row)return "Profile settings are unavailable.";
      revalidatePath("/", "layout");
      return null;
    }
    await sql`INSERT INTO operator_profiles(distributor_id,profile_id,name,email,phone,title)
      SELECT id,${id},${name},${email},${phone},${title} FROM distributors WHERE code=${distributor}
      ON CONFLICT(distributor_id,profile_id) DO UPDATE SET name=excluded.name,email=excluded.email,phone=excluded.phone,title=excluded.title`;
    revalidatePath("/", "layout");
    return null;
  } catch { return "Could not save the profile."; }
}
