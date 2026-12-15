import { DeleteWarehouse } from "../delete-control";
import { notFound } from "next/navigation";
import { readWarehouses,readWarehouseMedicines,readWarehouseArrivals,readWarehouseSales,readWarehouseStockValue } from "@/lib/inventory/ledger";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { requireInventoryProject,pageOffset } from "../../_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "../../_ledger/ui";
import { Pagination } from "../../_ledger/documents";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{page?:string}>}) {
  const {id}=await params;
  const project=await requireInventoryProject(id);
  const offset=pageOffset((await searchParams).page);
  const [warehouses,medicines,arrivals,sales,value]=await Promise.all([readWarehouses(),readWarehouseMedicines(id),readWarehouseArrivals(id,offset),readWarehouseSales(id),readWarehouseStockValue(id)]);
  const warehouse=warehouses.find(w=>w.id===id);
  if(!warehouse) notFound();
  const money=(amount:string|null,currency=project.currency)=>amount===null?"—":formatCurrency(amount,currency);
  return <main className="space-y-5"><Header title={warehouse.name} description={[warehouse.code,warehouse.location].filter(Boolean).join(" · ")}
    actions={<><ActionLink href="/inventory/warehouses">Back to warehouses</ActionLink><ActionLink href={`/inventory/warehouses/${id}/edit`} primary>Edit warehouse</ActionLink><DeleteWarehouse warehouse={warehouse} others={warehouses.filter(w=>w.active&&w.id!==id)}/></>}/>
    <dl className={`${panelStyle} grid gap-3 sm:grid-cols-3`}>
      {Object.entries({ "On hand":warehouse.physical, Available:warehouse.saleable, "Inbound in transit":warehouse.in_transit,
        "Cost of on-hand stock":money(value.on_hand), "Cost of goods available":money(value.available), "Available units without cost":value.unknown_available
      }).map(([label,value])=><div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-semibold">{value}</dd></div>)}
    </dl>
    {(Number(value.unknown_on_hand)>0||Number(warehouse.legacy)>0)&&<p className="text-sm text-muted-foreground">
      Stock values include known costs. {Number(value.unknown_on_hand)>0&&`${value.unknown_on_hand} on-hand units have unknown cost. `}
      {Number(warehouse.legacy)>0&&`${warehouse.legacy} unreconciled legacy units are excluded.`}
    </p>}
    <section className="space-y-2"><h2 className="font-semibold">Posted sales and returns</h2>
      <LedgerTable title="Warehouse sales totals" mobileCards columns={["Currency","Sales","Net sales","Net sales tax","Net billed","Cost of goods sold","Gross profit"]}
        rows={sales.map(total=>[total.currency,total.sales,money(total.net,total.currency),money(total.tax,total.currency),money(total.billed,total.currency),money(total.cost,total.currency),money(total.profit,total.currency)])}/>
    </section>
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
