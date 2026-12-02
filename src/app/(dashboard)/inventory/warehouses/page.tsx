import RecordPreview from "../_ledger/record-preview";
import { readWarehouses } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "../_ledger/ui";

export default async function Page() {
  await requireInventoryProject();
  const rows=await readWarehouses();
  return <main className="space-y-5"><Header title="Warehouses" description="Track where stock is held, what can be sold, and what is still in transit."
    actions={<ActionLink href="/inventory/warehouses/new" primary>New warehouse</ActionLink>}/>
    <LedgerTable title="Warehouses" columns={["Warehouse","Code","Location","On hand","Available","Inbound in transit","Status","Details"]}
      rows={rows.map(w=>[w.name,w.code,w.location||"—",w.physical,w.saleable,w.in_transit,w.active?"Active":"Inactive",
        <RecordPreview key={w.id} label={w.name} href={`/inventory/warehouses/${w.id}`}
          facts={[["Code",w.code],["Location",w.location||"—"],["On hand",w.physical],["Saleable",w.saleable],["In transit",w.in_transit]]}/>])}/>
  </main>;
}
