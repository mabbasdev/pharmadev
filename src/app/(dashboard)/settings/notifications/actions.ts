"use server";
import { requireStaff } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { featureState,routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";

const schema=z.object({enabled:z.boolean(),recipient:z.string().trim().max(240),lead:z.number().int().min(1).max(259200),repeat:z.number().int().min(1).max(10080),stockEmail:z.boolean(),stockInApp:z.boolean()})
  .refine(value=>!value.enabled&&!value.stockEmail&&!value.recipient||z.email().safeParse(value.recipient).success);
export async function saveExpiryPreferences(raw:unknown) {
  await requireStaff();
  const data=schema.safeParse(raw);
  if(!data.success)return "Enter a valid email address and valid alert intervals.";
  if(!workspaceConfigured())return "Notification settings are unavailable.";
  const {policies}=await readFeatureSettings();
  if(routeFeatureState("/settings/notifications",policies)!=="available"||(data.data.enabled&&featureState("expiry_email_alerts",policies)!=="available"))
    return "Ask your administrator to enable expiry emails.";
  if(data.data.stockEmail&&featureState("stock_email_alerts",policies)!=="available")return "Ask your administrator to enable stock emails.";
  const {sql,distributor}=developmentConnection();
  try{
    await sql`INSERT INTO expiry_notification_settings(distributor_id,email_enabled,recipient,lead_days,lead_minutes,repeat_minutes,stock_email_enabled,stock_in_app)
      SELECT id,${data.data.enabled},${data.data.recipient},${Math.ceil(data.data.lead/1440)},${data.data.lead},${data.data.repeat},${data.data.stockEmail},${data.data.stockInApp}
      FROM distributors WHERE code=${distributor} ON CONFLICT(distributor_id) DO UPDATE SET
        email_enabled=excluded.email_enabled,recipient=excluded.recipient,lead_days=excluded.lead_days,lead_minutes=excluded.lead_minutes,
        repeat_minutes=excluded.repeat_minutes,stock_email_enabled=excluded.stock_email_enabled,stock_in_app=excluded.stock_in_app`;
    for(const path of ["/settings/notifications","/notifications","/inventory/expiry"])revalidatePath(path);
    return null;
  }catch{return "Could not save alert settings.";}
}
