import { alertMailSettings } from "@/lib/inventory/alert-mail";
import { featureState } from "@/lib/features/definitions";
import { readExpirySettings } from "@/lib/inventory/notifications";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { Header } from "../../inventory/_ledger/ui";
import { ExpirySettingsForm } from "./expiry-settings-form";

export default async function Page(){
  const {policies}=await requireInventoryProject(),settings=await readExpirySettings();
  return <main className="max-w-5xl space-y-5"><Header title="Notification Settings" description="Choose which stock and expiry alerts to receive and how often."/>
    <ExpirySettingsForm settings={settings} allowed={featureState("expiry_email_alerts",policies)==="available"}
      appAllowed={featureState("stock_in_app_alerts",policies)==="available"} stockAllowed={featureState("stock_email_alerts",policies)==="available"}
      configured={Boolean(alertMailSettings()?.sender)}/>
  </main>;
}
