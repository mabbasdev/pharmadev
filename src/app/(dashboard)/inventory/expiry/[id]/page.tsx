import { notFound } from "next/navigation";
import { readBatches,readLayers,readMovements } from "@/lib/inventory/ledger";
import { formatCurrency } from "@/lib/utils";
import { requireInventoryProject,pageOffset } from "../../_ledger/page-data";
import { ActionLink,Header,LedgerTable,MovementTable,panelStyle } from "../../_ledger/ui";
import { Pagination } from "../../_ledger/documents";
import { BatchFacts } from "../../_ledger/batch-list";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{page?:string}>}) {
  const {id}=await params;
  const project=await requireInventoryProject(id);
  const offset=pageOffset((await searchParams).page);
  const [[batch],layers,movements]=await Promise.all([readBatches(id),readLayers(id),readMovements({batch:id},offset)]);
  if(!batch) notFound();
  return <main className="space-y-5"><Header title={batch.lot_number} description={batch.medicine}
    actions={<><ActionLink href="/inventory/expiry">Back to expiry</ActionLink><ActionLink href={`/inventory/adjustments/new?batch=${id}`}>Adjust stock</ActionLink><ActionLink href={`/inventory/expiry/${id}/edit`} primary>Edit lot</ActionLink></>}/>
    <section className={panelStyle}><BatchFacts batch={batch} currency={project.currency}/>{batch.notes && <p className="whitespace-pre-wrap break-words text-sm">{batch.notes}</p>}</section>
    <h2 className="font-semibold">Warehouse and receipt balances</h2>
    <LedgerTable title="Warehouse and receipt balances" columns={["Warehouse","Receipt","On hand","Unit cost"]}
      rows={layers.map(l=>[l.warehouse,l.receipt_reference || l.receipt_id.slice(0,8),l.quantity,l.unit_cost===null?"—":formatCurrency(Number(l.unit_cost),project.currency)])}/>
    <h2 className="font-semibold">Stock activity</h2><MovementTable rows={movements.slice(0,50)}/>
    <Pagination path={`/inventory/expiry/${id}`} offset={offset} more={movements.length>50}/>
  </main>;
}
