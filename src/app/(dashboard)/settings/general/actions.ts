"use server";
import { requireStaff } from "@/lib/auth/access";

import { revalidatePath } from "next/cache";
import { validPhone } from "@/lib/phone";
import { z } from "zod";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { currentDistributorId,uploadImage,validateImage,discardUploads,ImageUploadError } from "@/lib/media/imagekit";

const field=(max:number)=>z.string().trim().max(max);
const identity=z.object({
  merchant:field(160).min(1).refine(name=>!/[\x00-\x1f]/.test(name)), address:field(350), phone:field(30).refine(value=>!value||validPhone(value)),
  email:field(160).refine(value=>!value||z.email().safeParse(value).success),
  website:field(200).refine(value=>!value||/^https?:\/\/[^\s]+$/i.test(value)&&z.url().safeParse(value).success),
  businessLicense:field(100), registration:field(100), taxNumber:field(100), owner:field(160),
  businessDescription:field(700), licenseExpiry:z.union([z.literal(""),z.iso.date()]),
});

export async function saveGeneral(form:FormData) {
  await requireStaff();
  const parsed=identity.safeParse(Object.fromEntries(form));
  if(!parsed.success)return "Check the organization name, contact fields, and website URL.";
  if(!workspaceConfigured())return "General settings are unavailable.";
  let asset:Awaited<ReturnType<typeof uploadImage>>|undefined;
  try{
    if(routeFeatureState("/settings/general",(await readFeatureSettings()).policies)!=="available")return "General settings are unavailable.";
    const file=form.get("logo");
    if(file instanceof File && file.size){
      const extension=await validateImage(file);
      if(extension==="webp"||file.size>512*1024)return "Use a PNG or JPEG logo up to 512 KB.";
      asset=await uploadImage(file,extension,`/pharmadev/distributors/${await currentDistributorId()}/branding`);
    }
    const branding={...parsed.data,...(asset?{logo:asset.url}:form.get("removeLogo")==="on"?{logo:""}:{})};
    const {sql,distributor}=developmentConnection();
    const rows=await sql`WITH renamed AS (
      UPDATE distributors SET name=${parsed.data.merchant} WHERE code=${distributor} RETURNING id
    )
    INSERT INTO invoice_settings(distributor_id,appearance)
    SELECT id,${JSON.stringify(branding)}::jsonb FROM renamed
    ON CONFLICT(distributor_id) DO UPDATE SET appearance=invoice_settings.appearance||excluded.appearance
    RETURNING distributor_id`;
    if(!rows.length){
      if(asset)await discardUploads([asset.fileId]);
      return "The distributor could not be found.";
    }
    revalidatePath("/","layout");
    return null;
  }catch(error){
    if(asset&&error&&typeof error==="object"&&"code" in error&&/^[0-9A-Z]{5}$/.test(String(error.code))&&!String(error.code).startsWith("08"))
      await discardUploads([asset.fileId]);
    return error instanceof ImageUploadError?error.message:"Could not save general settings.";
  }
}
