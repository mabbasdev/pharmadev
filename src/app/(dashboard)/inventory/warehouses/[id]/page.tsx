import { DeleteWarehouse } from "../delete-control";
import { notFound } from "next/navigation";
import { readWarehouses,readWarehouseMedicines,readWarehouseArrivals,readSalesTotals } from "@/lib/inventory/ledger";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { requireInventoryProject,pageOffset } from "../../_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "../../_ledger/ui";
import { Pagination } from "../../_ledger/documents";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{page?:string}>}) {
  const {id}=await params;
  const project=await requireInventoryProject(id);
  const offset=pageOffset((await searchParams).page);
  const [warehouses,medicines,arrivals,sales]=await Promise.all([readWarehouses(),readWarehouseMedicines(id),readWarehouseArrivals(id,offset),readSalesTotals(id)]);
  const warehouse=warehouses.find(w=>w.id===id);
  if(!warehouse) notFound();
  const totals=sales[0];
  const money=(amount:string|null)=>amount===null?"—":formatCurrency(Number(amount),project.currency);
  return <main className="space-y-5"><Header title={warehouse.name} description={[warehouse.code,warehouse.location].filter(Boolean).join(" · ")}
    actions={<><ActionLink href="/inventory/warehouses">Back to warehouses</ActionLink><ActionLink href={`/inventory/warehouses/${id}/edit`} primary>Edit warehouse</ActionLink><DeleteWarehouse warehouse={warehouse} others={warehouses.filter(w=>w.active&&w.id!==id)}/></>}/>
    <dl className={`${panelStyle} grid gap-3 sm:grid-cols-3`}>
      {Object.entries({ "On hand":warehouse.physical, Available:warehouse.saleable, "Inbound in transit":warehouse.in_transit,
        Revenue:money(totals?.revenue??"0"), "Cost of goods sold":money(totals ? totals.cost : "0"), "Gross profit":money(totals ? totals.profit : "0")
      }).map(([label,value])=><div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-semibold">{value}</dd></div>)}
    </dl>
    <h2 className="font-semibold">Medicines in this warehouse</h2>
    <LedgerTable title="Warehouse stock" columns={["Medicine","SKU","Unit","On hand","Available"]}
      rows={medicines.map(m=>[m.name,m.sku,m.unit,m.physical,m.available])}/>
    <h2 className="font-semibold">Received shipments</h2>
    {arrivals.length===0 && <p className="text-sm text-muted-foreground">No warehouse shipments received yet.</p>}
    {arrivals.slice(0,50).map(a=>{
      const items=JSON.parse(a.items) as {medicine:string;units:string}[];
      return <details key={a.id} className="rounded-xl border border-border bg-card p-4">
        <summary className="cursor-pointer font-medium">{a.reference||a.source} · {formatDateTime(a.posted_at)}
          {a.group_code && <span className="ml-2 rounded-lg bg-primary/10 px-2 py-1 text-xs text-primary">Batch {a.group_code}</span>}</summary>
        <div className="mt-4 space-y-3"><LedgerTable title="Received medicines" columns={["Medicine","Units received"]} rows={items.map(i=>[i.medicine,i.units])}/>
          <ActionLink href={`/inventory/transfers/${a.id}`}>View shipment</ActionLink></div>
      </details>;
    })}
    <Pagination path={`/inventory/warehouses/${id}`} offset={offset} more={arrivals.length>50}/>
  </main>;
}
