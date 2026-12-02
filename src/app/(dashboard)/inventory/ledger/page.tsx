import { readMovements,readReconciliation } from "@/lib/inventory/ledger";
import { requireInventoryProject,pageOffset } from "../_ledger/page-data";
import { Header,LedgerTable,MovementTable } from "../_ledger/ui";
import { Pagination } from "../_ledger/documents";

export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}) {
  await requireInventoryProject();
  const offset=pageOffset((await searchParams).page);
  const [movements,balances]=await Promise.all([readMovements({},offset),readReconciliation()]);
  const flagged=balances.filter(b=>Number(b.difference)!==0).length;
  return <main className="space-y-5">
    <Header title="Inventory Ledger" description="Posted movements preserve quantities and receipt costs so you can trace every base unit by lot."/>
    <h2 className="font-semibold">Reconciliation by receipt layer</h2>
    <p className="text-sm text-muted-foreground">{flagged ? `${flagged} layer(s) have a difference.` : "Every posted layer balances."} Received + adjustments − sold = on hand + in transit.</p>
    <LedgerTable title="Receipt-layer reconciliation" columns={["Medicine","Lot","Received","Adjustments","Sold","On hand","In transit","Difference"]}
      rows={balances.map(b=>[b.medicine,b.lot_number,b.quantity_received,b.adjusted,b.sold,b.on_hand,b.in_transit,b.difference])}/>
    <h2 className="font-semibold">Posted movements</h2><MovementTable rows={movements.slice(0,50)}/>
    <Pagination path="/inventory/ledger" offset={offset} more={movements.length>50}/>
  </main>;
}
