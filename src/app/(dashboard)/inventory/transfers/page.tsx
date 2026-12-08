import { readWholeLotRelocations } from "@/lib/inventory/ledger";
import { readShipmentQueue } from "@/lib/inventory/shop";
import { Pagination } from "../_ledger/documents";
import { formatDateTime,cn } from "@/lib/utils";
import { pageOffset,requireInventoryProject } from "../_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "../_ledger/ui";

export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}){
  await requireInventoryProject();
  const offset=pageOffset((await searchParams).page);
  const [rows,relocations]=await Promise.all([readShipmentQueue(offset),readWholeLotRelocations()]);
  return <main className="space-y-5"><Header title="Stock Transfers" description="Review requests and follow stock from approval through receipt."
    actions={<ActionLink href="/inventory/transfers/new" primary>New transfer</ActionLink>}/>
    <LedgerTable title="Warehouse transfers" columns={["Reference","Source","Destination","Submitted","Status","Actions"]}
      rows={rows.slice(0,50).map(r=>[r.reference,r.source,r.destination,formatDateTime(r.submitted),
        <span key="status" className={cn("rounded-full px-2.5 py-1 text-xs font-semibold",r.status==="Pending approval"?"bg-warning/15 text-warning":r.status==="Rejected"?"bg-destructive/10 text-destructive":r.status==="Received"?"bg-success/10 text-success":"bg-muted text-foreground")}>{r.status}</span>,
        <ActionLink key={r.id} href={`/inventory/transfers/${r.id}`}>{r.status==="Pending approval"?"Review":"View"}</ActionLink>])}/>
    <Pagination path="/inventory/transfers" offset={offset} more={rows.length>50}/>
    {relocations.length>0&&<section className="space-y-3">
      <h2 className="font-semibold">Recent whole-lot relocations</h2>
      <LedgerTable title="Completed whole-lot relocations" columns={["Reference","Medicine","Lot","Source","Destination","Units","Posted"]}
        rows={relocations.map(move=>[move.reference,move.medicine,move.lot_number,move.source,move.destination,move.quantity,formatDateTime(move.posted_at)])}/>
    </section>}
  </main>;
}
