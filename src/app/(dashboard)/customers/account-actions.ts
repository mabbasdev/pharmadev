"use server";
import { requireStaff } from "@/lib/auth/access";

import { createHash,randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { featureState,routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { readRange } from "@/lib/business-period";
import { readAccount,readCustomerProfile } from "@/lib/reporting/data";
import { accountTable,accountSummary } from "@/lib/reporting/format";
import { discardUploads,ImageUploadError,uploadImage,validateImage } from "@/lib/media/imagekit";
import { sealStatementToken } from "@/lib/reporting/statement-token";
import { writeTransactionColumns } from "@/lib/reporting/preferences";

async function profileAllowed(share=false) {
  if(!workspaceConfigured())return false;
  const {policies}=await readFeatureSettings();
  return routeFeatureState("/customers/all",policies)==="available"&&(!share||featureState("customer_public_statements",policies)==="available");
}

export async function saveTransactionColumns(columns:unknown) {
  await requireStaff();
  const parsed=z.array(z.enum(["Date (PKT)","Reference","Customer","Type","Method","Currency","Debit","Credit","Balance"])).max(9).safeParse(columns);
  if(!parsed.success||!workspaceConfigured())return "Invalid column preferences.";
  const {policies}=await readFeatureSettings();
  if(!["/customers/transactions","/customers/all","/reports/customers"].some(path=>routeFeatureState(path,policies)==="available"))
    return "Transactions are unavailable.";
  try{await writeTransactionColumns([...new Set(parsed.data)]);return null;}catch{return "Could not save columns.";}
}

export async function changeCustomerLifecycle(id:string,operation:"archive"|"restore"|"delete") {
  await requireStaff();
  if(!z.uuid().safeParse(id).success||!["archive","restore","delete"].includes(operation)||!await profileAllowed())return "Customer access is unavailable.";
  const {sql,distributor}=developmentConnection();
  try{
    await sql`SELECT change_customer_lifecycle(${distributor},${id},${operation})`;
    revalidatePath("/customers","layout");revalidatePath("/sales","layout");
    return null;
  }catch(error){
    return error instanceof Error&&error.message.includes("Settle the customer balance")?
      "Settle the customer balance before deleting the profile.":"Could not update customer status.";
  }
}

export async function saveCustomerProfileExtras(id:string,form:FormData) {
  await requireStaff();
  if(!(form instanceof FormData)||!z.uuid().safeParse(id).success||!await profileAllowed())return "Customer access is unavailable.";
  const notes=z.string().trim().max(2000).safeParse(form.get("notes"));
  if(!notes.success)return "Notes must be 2,000 characters or fewer.";
  const {policies}=await readFeatureSettings();
  const imageAllowed=featureState("customer_profile_images",policies)==="available";
  const file=form.get("image");
  const remove=form.get("remove")==="yes";
  if((file||remove)&&!imageAllowed)return "Ask your administrator to enable customer profile images.";
  const {sql,distributor}=developmentConnection();
  let uploaded:Awaited<ReturnType<typeof uploadImage>>|undefined;
  try{
    const [customer]=await sql`SELECT d.id AS distributor_id FROM pos_customers c JOIN distributors d ON c.distributor_id=d.id
      WHERE d.code=${distributor} AND c.id=${id} AND c.archived_at IS NULL`;
    if(!customer)return "Customer is unavailable.";
    if(file instanceof File)uploaded=await uploadImage(file,await validateImage(file),
      `/pharmadev/distributors/${customer.distributor_id}/profiles/customers/${id}/avatar`);
    const avatar=remove?"":uploaded?.url??null;
    const rows=await sql`UPDATE pos_customers c SET notes=${notes.data},avatar=coalesce(${avatar},c.avatar)
      FROM distributors d WHERE d.code=${distributor} AND c.distributor_id=d.id AND c.id=${id} AND c.archived_at IS NULL RETURNING c.id`;
    if(!rows.length){
      if(uploaded)await discardUploads([uploaded.fileId]);
      return "Customer is unavailable.";
    }
    revalidatePath(`/customers/all/${id}`);return null;
  }catch(error){
    if(uploaded&&typeof error==="object"&&error!==null&&"code" in error&&typeof error.code==="string"&&/^[0-9A-Z]{5}$/.test(error.code)&&!error.code.startsWith("08"))
      await discardUploads([uploaded.fileId]);
    return error instanceof ImageUploadError?error.message:"Could not save profile details.";
  }
}

export async function generateStatementLink(id:string,search:unknown) {
  await requireStaff();
  if(!z.uuid().safeParse(id).success||!await profileAllowed(true))return {error:"Statement sharing is unavailable."};
  const inputs=z.object({period:z.string(),from:z.string(),to:z.string()}).safeParse(search);
  if(!inputs.success)return {error:"Invalid statement dates."};
  const customer=await readCustomerProfile(id);
  if(!customer||customer.archived_at)return {error:"Customer is unavailable."};
  const range=readRange(inputs.data,"all");
  const {rows,totals}=await readAccount(range,{customer:id,order:"asc",limit:1001});
  if(rows.length>1000)return {error:"Choose a shorter period to share a statement."};
  const token=randomBytes(32).toString("base64url"),hash=createHash("sha256").update(token).digest("hex");
  const table=accountTable(rows,true),summary=accountSummary(totals);
  const {sql,distributor}=developmentConnection();
  try{
    const [,inserted]=await sql.transaction([
      sql`SELECT id FROM distributors WHERE code=${distributor} FOR UPDATE`,
      sql`WITH allowed_customer AS (
        SELECT c.distributor_id,c.id FROM pos_customers c JOIN distributors d ON d.id=c.distributor_id
        WHERE d.code=${distributor} AND c.id=${id} AND c.archived_at IS NULL
      ), revoked AS (
        UPDATE customer_statement_links l SET revoked_at=now() FROM allowed_customer c
        WHERE l.distributor_id=c.distributor_id AND l.customer_id=c.id AND l.revoked_at IS NULL
      ) INSERT INTO customer_statement_links(token_hash,distributor_id,customer_id,statement,encrypted_token)
      SELECT ${hash},c.distributor_id,c.id,${JSON.stringify({name:customer.name,range,table,summary,currency:(await readFeatureSettings()).currency})}::jsonb,${sealStatementToken(token)}
      FROM allowed_customer c RETURNING token_hash`,
    ]);
    if(!inserted.length)return {error:"Customer is unavailable."};
    revalidatePath(`/customers/all/${id}`);
    return {path:`/statement/${token}`};
  }catch{return {error:"Could not create the statement link."};}
}

export async function revokeStatementLink(id:string) {
  await requireStaff();
  if(!z.uuid().safeParse(id).success||!await profileAllowed())return "Customer access is unavailable.";
  const {sql,distributor}=developmentConnection();
  try{
    await sql.transaction([
      sql`SELECT id FROM distributors WHERE code=${distributor} FOR UPDATE`,
      sql`UPDATE customer_statement_links l SET revoked_at=now() FROM distributors d
      WHERE d.code=${distributor} AND l.distributor_id=d.id AND l.customer_id=${id} AND l.revoked_at IS NULL`,
    ]);
    revalidatePath(`/customers/all/${id}`);
    return null;
  }catch{return "Could not revoke the statement link.";}
}
