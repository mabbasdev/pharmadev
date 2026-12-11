"use server";
import { requireStaff,requireWorkspace } from "@/lib/auth/access";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection, workspaceConfigured } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { featureState, routeFeatureState } from "@/lib/features/definitions";
import { saleColumns, type SaleColumn } from "@/lib/inventory/invoices";
import { writeSaleColumns } from "@/lib/inventory/sales";

async function allowed(path: string) {
  return workspaceConfigured() && routeFeatureState(path,(await readFeatureSettings()).policies)==="available";
}

export async function saveSaleColumns(keys: SaleColumn[]) {
  await requireWorkspace();
  if (!Array.isArray(keys) || keys.length > Object.keys(saleColumns).length || !keys.every(key=>Object.hasOwn(saleColumns,key)))
    return "Invalid columns.";
  try {
    if (!await allowed("/sales/all")) return "Sales access is unavailable.";
    await writeSaleColumns([...new Set(keys)]);
    return null;
  } catch { return "Could not save your column preferences."; }
}

const operation = z.object({
  saleId: z.uuid(), requestId: z.uuid(), action: z.enum(["refund","delete"]), restock: z.boolean(),
  reason: z.string().trim().min(1).max(500), method: z.enum(["cash","card","mobile"]).nullable(),
});

export async function changeSale(raw: unknown) {
  const {user,seller}=await requireWorkspace();
  const parsed = operation.safeParse(raw);
  if (!parsed.success) return "Enter a reason to continue.";
  try {
    if (!await allowed("/sales/all") || (parsed.data.action==="refund" && !await allowed("/sales/returns")))
      return "Contact your administrator for access.";
    const { sql, distributor } = developmentConnection();
    const { saleId, requestId, action, reason, method, restock } = parsed.data;
    await sql.transaction([
      ...(seller?[sql`SELECT pharmadev_assert_seller_sale(${distributor},${user.id},${saleId})`]:[]),
      sql`SELECT set_config('pharmadev.document_operator',${user.id},true),set_config('pharmadev.invoice_issuer',${user.name},true)`,
      sql`SELECT manage_pos_sale(${distributor},${requestId},${saleId},${action},${reason},${method},${restock})`,
    ]);
    for (const path of ["/inventory","/sales","/dashboard","/reports"]) revalidatePath(path,"layout");
    return null;
  } catch (error) {
    if (error && typeof error==="object" && "code" in error && error.code==="P0001" && "message" in error)
      return String(error.message);
    return "Could not confirm the sale update. Retry with the same details.";
  }
}

const invoiceStyle = z.object({
  footer:z.string().trim().max(240),
  reverseNote:z.string().trim().max(240),
  paymentTerms:z.string().trim().max(2500),
  warranty:z.string().trim().max(2500),
  thermalWidth:z.enum(["58","80"]),
});
export async function saveInvoiceSettings(raw: unknown) {
  await requireStaff();
  const parsed = invoiceStyle.safeParse(raw);
  if (!parsed.success) return "Check the invoice field lengths.";
  try {
    if (!await allowed("/settings/invoice")) return "Invoice settings are unavailable.";
    const { sql, distributor } = developmentConnection();
    await sql`INSERT INTO invoice_settings(distributor_id,appearance)
      SELECT id,${JSON.stringify(parsed.data)}::jsonb FROM distributors WHERE code=${distributor}
      ON CONFLICT(distributor_id) DO UPDATE SET appearance=invoice_settings.appearance||excluded.appearance`;
    revalidatePath("/settings/invoice");
    revalidatePath("/sales","layout");
    revalidatePath("/purchases","layout");
    return null;
  } catch { return "Could not save invoice settings."; }
}

const refundSchema=z.object({saleId:z.uuid(),requestId:z.uuid(),reason:z.string().trim().min(1).max(500),method:z.enum(["cash","card","mobile"]),
  items:z.array(z.object({lineId:z.string().regex(/^\d{1,19}$/),quantity:z.number().int().min(1).max(1000000),restock:z.boolean()})).min(1).max(500)});

export async function refundSaleItems(raw:unknown) {
  const {user,seller}=await requireWorkspace();
  const request=refundSchema.safeParse(raw);
  if(!request.success)return {error:"Select the items and enter a reason."};
  try {
    if(!await allowed("/sales/returns"))return {error:"Sales returns are unavailable."};
    const {sql,distributor}=developmentConnection();
    const {saleId,requestId,reason,method,items}=request.data;
    await sql.transaction([
      ...(seller?[sql`SELECT pharmadev_assert_seller_sale(${distributor},${user.id},${saleId})`]:[]),
      sql`SELECT set_config('pharmadev.invoice_issuer',${user.name},true),set_config('pharmadev.document_operator',${user.id},true)`,
      sql`SELECT post_item_refund(${distributor},${requestId},${saleId},${reason},${method},${JSON.stringify(items)}::jsonb)`,
    ]);
    for(const path of ["/sales","/inventory","/dashboard","/reports"])revalidatePath(path,"layout");
    return {id:requestId};
  }catch(error){
    return {error:error&&typeof error==="object"&&"code" in error&&error.code==="P0001"&&"message" in error
      ?String(error.message):"Could not confirm the refund. Retry with the same details."};
  }
}

export async function dispatchSale(id:string) {
  await requireStaff();
  if(!z.uuid().safeParse(id).success)return {error:"Invalid sale."};
  try{
    if(!workspaceConfigured())return {error:"Dispatch access is unavailable."};
    const {policies}=await readFeatureSettings();
    if(featureState("rider_dispatch",policies)!=="available"||(routeFeatureState("/sales/all",policies)!=="available"&&routeFeatureState("/sales/invoices",policies)!=="available"))
      return {error:"Dispatch access is unavailable."};
    const {sql,distributor}=developmentConnection();
    const [row]=await sql`SELECT dispatch_pos_sale(${distributor},${id})::text AS destination`;
    revalidatePath("/sales","layout");
    return {location:JSON.parse(row.destination) as import("@/lib/inventory/delivery").DeliveryLocation};
  }catch(error){
    return {error:error&&typeof error==="object"&&"code" in error&&error.code==="P0001"&&"message" in error
      ?String(error.message):"Could not confirm dispatch."};
  }
}
