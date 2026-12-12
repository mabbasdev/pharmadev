"use server";

import { randomBytes,randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { deliveryAccess } from "@/lib/inventory/delivery-directory";
import { supplierShareUrl,supplierTokenHash } from "@/lib/inventory/suppliers";
import { sealStatementToken } from "@/lib/reporting/statement-token";

const short=(max:number)=>z.string().trim().max(max);
const profile=z.object({
  name:short(160).min(2),contact_name:short(160),phone:short(40),email:z.union([z.literal(""),z.email().max(160)]),
  address:short(400),drug_license:short(120),license_expires_on:z.union([z.literal(""),z.iso.date()]),
  tax_number:short(120),notes:short(1000),version:z.string().regex(/^\d{1,19}$/).optional(),
});

export async function saveSupplier(id:string|null,form:FormData){
  await requireStaff();
  const parsed=profile.safeParse(Object.fromEntries(form));
  if(!parsed.success||(id&&(!z.uuid().safeParse(id).success||!parsed.data.version)))return {error:"Check the required fields and contact details."};
  const data=parsed.data,file=form.get("license_pdf");
  const remove=form.get("remove_license")==="on";
  let contents:string|null=null;
  let filename:string|null=null;
  if(file instanceof File&&file.size){
    const signature=await file.slice(0,5).text();
    if(file.type!=="application/pdf"||file.size>4*1024*1024||signature!=="%PDF-")return {error:"Choose a valid PDF up to 4 MB."};
    contents=Buffer.from(await file.arrayBuffer()).toString("base64");
    filename=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,100);
  }
  if((contents||data.license_expires_on)&&!data.drug_license)return {error:"Enter the drug license number."};
  if(!await deliveryAccess("/purchases/suppliers"))return {error:"Supplier access is unavailable."};
  const {sql,distributor}=developmentConnection(),key=id??randomUUID();
  try{
    const [row]=id?await sql`UPDATE suppliers s SET name=${data.name},contact_name=${data.contact_name},phone=${data.phone},email=${data.email},
      address=${data.address},drug_license=${data.drug_license},license_expires_on=${data.license_expires_on||null}::date,
      tax_number=${data.tax_number},notes=${data.notes},profile_version=s.profile_version+1,
      license_pdf=CASE WHEN ${contents}::text IS NOT NULL THEN decode(${contents},'base64') WHEN ${remove} THEN NULL ELSE s.license_pdf END,
      license_filename=CASE WHEN ${contents}::text IS NOT NULL THEN ${filename} WHEN ${remove} THEN NULL ELSE s.license_filename END
      FROM distributors d WHERE d.id=s.distributor_id AND d.code=${distributor} AND s.id=${key}
        AND s.profile_version=${data.version}::bigint AND (${data.drug_license}<>'' OR s.license_pdf IS NULL OR ${remove}) RETURNING s.id`
      :await sql`INSERT INTO suppliers(id,distributor_id,name,contact_name,phone,email,address,drug_license,license_expires_on,tax_number,notes,license_pdf,license_filename)
        SELECT ${key},d.id,${data.name},${data.contact_name},${data.phone},${data.email},${data.address},${data.drug_license},${data.license_expires_on||null}::date,
          ${data.tax_number},${data.notes},decode(${contents},'base64'),${filename} FROM distributors d WHERE d.code=${distributor} RETURNING id`;
    if(!row)return {error:"Reload the supplier before saving. Remove the stored PDF if clearing its license number."};
    revalidatePath("/purchases/suppliers","layout");
    revalidatePath("/inventory/medicines","layout");
    return {id:key};
  }catch(error){
    return {error:error&&typeof error==="object"&&"code" in error&&error.code==="23505"?"This supplier name already exists.":"Could not save the supplier."};
  }
}

export async function changeSupplierLink(id:string,days:number){
  await requireStaff();
  if(!z.uuid().safeParse(id).success||!Number.isInteger(days)||days<0||days>90)return {error:"Choose an expiry between 1 and 90 days."};
  if(!await deliveryAccess("/purchases/suppliers"))return {error:"Supplier access is unavailable."};
  if(process.env.PHARMADEV_LOCAL_POSTGRES==="1")return {error:"Create or revoke public links in the hosted workspace."};
  const token=days?randomBytes(32).toString("base64url"):null;
  const sealed=token?sealStatementToken(token):null;
  if(days&&!supplierShareUrl(sealed,new Date(Date.now()+86400000).toISOString()))return {error:"Configure APP_PUBLIC_URL to share supplier history."};
  const {sql,distributor}=developmentConnection();
  try{
    const [row]=await sql`UPDATE suppliers s SET share_hash=${token?supplierTokenHash(token):null},share_token=${sealed},
      share_expires_at=CASE WHEN ${days}>0 THEN now()+make_interval(days=>${days}::int) END
      FROM distributors d WHERE d.id=s.distributor_id AND d.code=${distributor} AND s.id=${id} RETURNING s.id`;
    if(!row)return {error:"Supplier is unavailable."};
    revalidatePath(`/purchases/suppliers/${id}`);
    return {success:true};
  }catch{return {error:"Could not update the supplier link."};}
}
