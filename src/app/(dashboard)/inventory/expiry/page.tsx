import { z } from "zod";
import { readBatches, readWarehouses } from "@/lib/inventory/ledger";
import { readExpirySettings } from "@/lib/inventory/notifications";
import { lotExpiryStatus } from "@/lib/inventory/expiry";
import { requireInventoryProject } from "../_ledger/page-data";
import { ActionLink, Header } from "../_ledger/ui";
import { ExpiryCatalog } from "./expiry-catalog";

export default async function Page({ searchParams }: { searchParams: Promise<{ warehouse?: string }> }) {
  await requireInventoryProject();
  const warehouse = z.uuid().safeParse((await searchParams).warehouse).data;
  const [lots, settings, warehouses] = await Promise.all([
    readBatches(undefined, undefined, warehouse), readExpirySettings(), readWarehouses(),
  ]);
  const available = lots.filter(lot => Number(lot.physical) > 0 || Number(lot.in_transit) > 0)
    .map(({ id, medicine, sku, lot_number, expiry_cutoff, physical, saleable, in_transit }) => ({
      id, medicine, sku, lot_number, expiry_cutoff, physical, saleable, in_transit,
      expiry: lotExpiryStatus(expiry_cutoff, settings.lead_minutes),
    }));
  return <main className="space-y-5">
    <Header title="Expiry Management" description="Track dated lots with stock on hand or in transit. Expired lots are excluded from POS."
      actions={<ActionLink primary href="/inventory/expiry/assign">Assign expiry</ActionLink>} />
    <ExpiryCatalog lots={available} warehouse={warehouse ?? "all"}
      warehouses={warehouses.map(({ id, name, code }) => ({ value: id, label: `${code} · ${name}` }))} />
  </main>;
}
