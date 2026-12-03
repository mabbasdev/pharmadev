import { featureState } from "@/lib/features/definitions";
import { readExpirySettings } from "@/lib/inventory/notifications";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { Header } from "../../inventory/_ledger/ui";
import { ExpirySettingsForm } from "./expiry-settings-form";

export default async function Page(){
  const {policies}=await requireInventoryProject(),settings=await readExpirySettings();
  return <main className="max-w-3xl space-y-5"><Header title="Notification Settings" description="Configure inventory expiry reminders."/>
    <ExpirySettingsForm enabled={settings.enabled} recipient={settings.recipient} lead={settings.lead_days}
      allowed={featureState("expiry_email_alerts",policies)==="available"} configured={Boolean(process.env.SMTP_URL&&process.env.EXPIRY_EMAIL_FROM&&(process.env.EXPIRY_CRON_SECRET?.length??0)>=24)}/>
  </main>;
}
