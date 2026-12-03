"use server";

import { createHash,randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { featureState,routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";
import { developmentConnection,isDevelopment } from "@/lib/db/development";
import { readRange } from "@/lib/business-period";
import { readAccount,readCustomerProfile } from "@/lib/reporting/data";
import { accountTable,accountSummary } from "@/lib/reporting/format";
import { writeTransactionColumns } from "@/lib/reporting/preferences";

async function profileAllowed(share=false) {
  if(!isDevelopment())return false;
  const {policies}=await readFeatureSettings();
  return routeFeatureState("/customers/all",policies)==="available"&&(!share||featureState("customer_public_statements",policies)==="available");
}

export async function saveTransactionColumns(columns:unknown) {
  const parsed=z.array(z.enum(["Date (PKT)","Reference","Customer","Type","Method","Currency","Debit","Credit","Balance"])).max(9).safeParse(columns);
  if(!parsed.success||!isDevelopment())return "Invalid column preferences.";
  const {policies}=await readFeatureSettings();
  if(!["/customers/transactions","/customers/all","/reports/customers"].some(path=>routeFeatureState(path,policies)==="available"))
    return "Transactions are unavailable.";
  try{await writeTransactionColumns([...new Set(parsed.data)]);return null;}catch{return "Could not save columns.";}
}

export async function archiveCustomer(id:string) {
  if(!z.uuid().safeParse(id).success||!await profileAllowed())return "Customer access is unavailable.";
  const {sql,distributor}=developmentConnection();
  try{
    await sql.transaction([
      sql`SELECT id FROM distributors WHERE code=${distributor} FOR UPDATE`,
      sql`UPDATE pos_customers c SET archived_at=now() FROM distributors d
        WHERE d.code=${distributor} AND c.id=${id} AND c.distributor_id=d.id AND c.archived_at IS NULL`,
      sql`UPDATE customer_statement_links l SET revoked_at=now() FROM distributors d
        WHERE d.code=${distributor} AND l.distributor_id=d.id AND l.customer_id=${id} AND revoked_at IS NULL`,
    ]);
    revalidatePath("/customers","layout");revalidatePath("/sales","layout");
    return null;
  }catch{return "Could not archive this customer.";}
}

export async function generateStatementLink(id:string,search:unknown) {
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
      ) INSERT INTO customer_statement_links(token_hash,distributor_id,customer_id,statement)
      SELECT ${hash},c.distributor_id,c.id,${JSON.stringify({name:customer.name,range,table,summary,currency:(await readFeatureSettings()).currency})}::jsonb
      FROM allowed_customer c RETURNING token_hash`,
    ]);
    if(!inserted.length)return {error:"Customer is unavailable."};
    revalidatePath(`/customers/all/${id}`);
    return {path:`/statement/${token}`};
  }catch{return {error:"Could not create the statement link."};}
}

export async function revokeStatementLink(id:string) {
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
