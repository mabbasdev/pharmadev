import { readInvoiceSettings } from "@/lib/inventory/sales";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import InvoiceSettingsForm from "./invoice-settings-form";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireInventoryProject();
  return <InvoiceSettingsForm initial={await readInvoiceSettings()} />;
}
