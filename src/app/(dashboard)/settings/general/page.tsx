import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { readInvoiceSettings } from "@/lib/inventory/sales";
import { imageKitConfigured } from "@/lib/media/imagekit";
import GeneralForm from "./general-form";

export default async function GeneralSettingsPage() {
  const {currency}=await requireInventoryProject();
  return <GeneralForm initial={await readInvoiceSettings()} currency={currency} uploadsEnabled={await imageKitConfigured()}/>;
}
