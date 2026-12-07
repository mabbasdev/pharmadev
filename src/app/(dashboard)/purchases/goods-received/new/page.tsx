import { notFound } from "next/navigation";
import { z } from "zod";
import { readWarehouses,readTemplates,readPurchaseDrafts } from "@/lib/inventory/ledger";
import { suggestPurchaseReference } from "@/lib/inventory/purchases";
import { readCatalog } from "@/lib/inventory/catalog";
import { routeFeatureState } from "@/lib/features/definitions";
import { ReceiptForm } from "@/app/(dashboard)/inventory/_ledger/forms";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { Header,ActionLink,LedgerTable,panelStyle } from "@/app/(dashboard)/inventory/_ledger/ui";
import { CatalogSelect } from "@/app/(dashboard)/inventory/medicines/catalog-fields";
import { Button } from "@/components/ui/button";

export default async function Page({searchParams}:{searchParams:Promise<{order?:string;standalone?:string}>}) {
  const project=await requireInventoryProject();
  const {order:id,standalone}=await searchParams;
  const canLink=routeFeatureState("/purchases/orders",project.policies)==="available";
  if(id&&(!z.uuid().safeParse(id).success||!canLink))notFound();
  const [warehouseData,catalog,templates,orders,suggestion,vendorSuggestion]=await Promise.all([readWarehouses(),readCatalog(),
    routeFeatureState("/inventory/templates",project.policies)==="available" ? readTemplates() : [],
    canLink?readPurchaseDrafts(id):[],suggestPurchaseReference("GR",id),id?null:suggestPurchaseReference("VEND")]);
  const order=id?orders[0]:undefined;
  if(id&&!order)notFound();
  const outstanding=order&&!order.closed_at?order.remaining:[];
  const eligible=orders.filter(o=>!o.closed_at&&o.remaining.length);
  return <main className="space-y-5">
    <Header title="New Goods Receipt" description="Record only the individual units delivered to the receiving warehouse."
      actions={<ActionLink href="/purchases/goods-received">Back to receipts</ActionLink>}/>
    {!order&&standalone==="yes"&&eligible.length>0&&<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"><p className="text-sm text-muted-foreground">This receipt records stock directly without linking a purchase order.</p><ActionLink href="/purchases/goods-received/new">Choose a purchase order</ActionLink></div>}
    {order?<section className={panelStyle}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold">Outstanding medicines on {order.reference}</h2><p className="text-sm text-muted-foreground">{order.supplier}</p></div>
        <div className="flex flex-wrap gap-2"><ActionLink href="/purchases/goods-received/new">Change order</ActionLink><ActionLink href={`/purchases/orders/${order.id}`}>View order</ActionLink></div>
      </div>
      {outstanding.length?<><LedgerTable title="Outstanding medicines" columns={["Medicine","SKU","Units left"]}
        rows={outstanding.map(i=>[i.medicineName??catalog.medicines.find(m=>m.id===i.medicineId)?.name??i.medicineId,i.sku??"—",i.quantity])}/>
        <p className="text-sm text-muted-foreground">For a partial delivery, adjust the quantities or remove medicines that have not arrived. Add separate rows if one medicine arrived in different lots.</p></>:
        <p className="text-sm text-muted-foreground">{order.closed_at?"This order is closed.":"All ordered units have been received."}</p>}
    </section>:eligible.length>0&&standalone!=="yes"&&<form className={panelStyle}>
      <div><h2 className="font-semibold">Which order is this delivery for?</h2><p className="text-sm text-muted-foreground">Choose a purchase order to fill in the supplier and outstanding items. Posting updates that order’s quantities and payment status.</p></div>
      <div className="flex flex-wrap gap-2"><div className="w-full sm:w-80"><CatalogSelect name="order" label="Open purchase order" placeholder="Select an open order"
        items={eligible.map(o=>({value:o.id,label:`${o.reference} · ${o.supplier}`}))}/></div><Button type="submit" variant="outline">Continue to receipt</Button><ActionLink href="?standalone=yes">Receive without a purchase order</ActionLink></div>
    </form>}
    {(order?outstanding.length>0:!eligible.length||standalone==="yes")&&<ReceiptForm currency={project.currency} key={id??"standalone"} suggestion={suggestion} vendorSuggestion={vendorSuggestion ?? "VEND-001"}
      medicines={catalog.medicines.map(m=>({id:m.id,name:m.name+" · "+m.sku+" · "+m.base_unit,search:[m.sku,m.formula,m.barcode,m.category,m.generic_name].join(" ")}))}
      suppliers={catalog.options.filter(o=>o.kind==="supplier")} warehouses={warehouseData} templates={templates} order={order}/>}
  </main>;
}
