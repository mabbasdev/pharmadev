import { readBatches } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "../_ledger/ui";

export default async function Page() {
  await requireInventoryProject();
  const batches=(await readBatches()).filter(b=>Number(b.physical)>0 || Number(b.in_transit)>0);
  return <main className="space-y-5"><Header title="Expiry Management" description="Lots with physical or in-transit stock, ordered by expiry date. Expired lots are excluded from POS."
    />
    <LedgerTable title="Batch expiry" columns={["Expiry","Medicine","Lot","On hand","Saleable","In transit","Details"]}
      rows={batches.map(b=>[b.expires_on,b.medicine,b.lot_number,b.physical,b.saleable,b.in_transit,
        <ActionLink key={b.id} href={`/inventory/expiry/${b.id}`}>View lot</ActionLink>])}/></main>;
}
