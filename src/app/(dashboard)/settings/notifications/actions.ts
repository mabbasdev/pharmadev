"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection,isDevelopment } from "@/lib/db/development";
import { featureState,routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";

const schema=z.object({enabled:z.boolean(),recipient:z.string().trim().max(240),lead:z.number().int().min(1).max(180)})
  .refine(value=>!value.enabled&&!value.recipient||z.email().safeParse(value.recipient).success);
export async function saveExpiryPreferences(raw:unknown) {
  const data=schema.safeParse(raw);
  if(!data.success)return "Enter a valid email address and a lead time from 1 to 180 days.";
  if(!isDevelopment())return "Notification settings are unavailable.";
  const {policies}=await readFeatureSettings();
  if(routeFeatureState("/settings/notifications",policies)!=="available"||(data.data.enabled&&featureState("expiry_email_alerts",policies)!=="available"))
    return "Ask your administrator to enable expiry emails.";
  const {sql,distributor}=developmentConnection();
  try{
    await sql`INSERT INTO expiry_notification_settings(distributor_id,email_enabled,recipient,lead_days)
      SELECT id,${data.data.enabled},${data.data.recipient},${data.data.lead} FROM distributors WHERE code=${distributor}
      ON CONFLICT(distributor_id) DO UPDATE SET email_enabled=excluded.email_enabled,recipient=excluded.recipient,lead_days=excluded.lead_days`;
    for(const path of ["/settings/notifications","/notifications","/inventory/expiry"])revalidatePath(path);
    return null;
  }catch{return "Could not save alert settings.";}
}
