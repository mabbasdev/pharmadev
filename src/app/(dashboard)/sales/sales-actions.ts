"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection, isDevelopment } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { saleColumns, type SaleColumn } from "@/lib/inventory/invoices";
import { writeSaleColumns } from "@/lib/inventory/sales";

async function allowed(path: string) {
  return isDevelopment() && routeFeatureState(path,(await readFeatureSettings()).policies)==="available";
}

export async function saveSaleColumns(keys: SaleColumn[]) {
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
  const parsed = operation.safeParse(raw);
  if (!parsed.success) return "Enter a reason to continue.";
  try {
    if (!await allowed("/sales/all") || (parsed.data.action==="refund" && !await allowed("/sales/returns")))
      return "Contact your administrator for access.";
    const { sql, distributor } = developmentConnection();
    const { saleId, requestId, action, reason, method, restock } = parsed.data;
    await sql`SELECT manage_pos_sale(${distributor},${requestId},${saleId},${action},${reason},${method},${restock})`;
    for (const path of ["/inventory","/sales","/dashboard","/reports"]) revalidatePath(path,"layout");
    return null;
  } catch (error) {
    if (error && typeof error==="object" && "code" in error && error.code==="P0001" && "message" in error)
      return String(error.message);
    return "Could not confirm the sale update. Retry with the same details.";
  }
}

const branding = z.object({
  merchant:z.string().trim().min(1).max(100),
  address:z.string().trim().max(240),
  phone:z.string().trim().max(60),
  email:z.string().trim().max(100).refine(value=>!value||z.email().safeParse(value).success),
  website:z.string().trim().max(140),
  footer:z.string().trim().max(240),
  thermalWidth:z.enum(["58","80"]),
});
export async function saveInvoiceSettings(raw: unknown) {
  const parsed = branding.safeParse(raw);
  if (!parsed.success) return "Check the business name, email and field lengths.";
  try {
    if (!await allowed("/settings/invoice")) return "Invoice settings are unavailable.";
    const { sql, distributor } = developmentConnection();
    await sql`INSERT INTO invoice_settings(distributor_id,appearance)
      SELECT id,${JSON.stringify(parsed.data)}::jsonb FROM distributors WHERE code=${distributor}
      ON CONFLICT(distributor_id) DO UPDATE SET appearance=excluded.appearance`;
    revalidatePath("/settings/invoice");
    revalidatePath("/sales","layout");
    return null;
  } catch { return "Could not save invoice settings."; }
}
