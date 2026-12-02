import { readShipmentRequests } from "@/lib/inventory/shop";
import { readCatalog } from "@/lib/inventory/catalog";
import { formatDateTime } from "@/lib/utils";
import { DocumentDetail } from "../../_ledger/documents";
import { requireInventoryProject } from "../../_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "../../_ledger/ui";
import ShipmentDecision from "../decision";

export const dynamic="force-dynamic";
export default async function Page({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  await requireInventoryProject(id);
  const [request]=await readShipmentRequests(id);
  if(!request||request.state==="approved")
    return <DocumentDetail id={id} path="/inventory/transfers" kinds={["dispatch","transfer_receipt","transfer_return"]}/>;
  const catalog=request.relocate ? null : await readCatalog(undefined,true);
  return <main className="space-y-5"><Header title={request.reference} description={request.status}
    actions={<ActionLink href="/inventory/transfers">Back to transfers</ActionLink>}/>
    <section className={panelStyle}>
      <p>{request.source} → {request.destination}</p><p className="text-sm text-muted-foreground">Submitted {formatDateTime(request.submitted_at)}</p>
      {request.relocate ? <p>Warehouse relocation moves all physical stock at approval, including held stock. Existing lot restrictions remain in effect.</p>:
        <LedgerTable title="Requested medicines" columns={["Medicine","Requested units"]} rows={request.items.map(i=>[catalog?.medicines.find(m=>m.id===i.medicineId)?.name??i.medicineId,i.quantity])}/>}
      {request.state==="pending"&&<ShipmentDecision id={id}/>}
    </section>
  </main>;
}
