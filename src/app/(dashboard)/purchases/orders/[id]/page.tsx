import Link from "@/components/ui/feature-link";
import { readOrderHistory,readPurchases } from "@/lib/inventory/purchases";
import { PurchaseChange,PurchaseStatus } from "../../purchase-controls";
import { notFound } from "next/navigation";
import { readPurchaseDrafts } from "@/lib/inventory/ledger";
import { readCatalog } from "@/lib/inventory/catalog";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { PrintInvoice } from "@/app/(dashboard)/inventory/_ledger/print";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params; await requireInventoryProject(id);
  const [[order],catalog,history,receipts]=await Promise.all([readPurchaseDrafts(id),readCatalog(undefined,true),readOrderHistory(id),readPurchases(null,"","","",null,0,id)]);
  if(!order) notFound();
  const money=(amount:string|null)=>amount===null?"—":formatCurrency(amount,order.currency);
  return <main className="space-y-5"><Header title={order.reference} description={`Purchase order · ${order.supplier} · ${formatDateTime(order.created_at)}`}/>
    <div className="flex flex-wrap gap-2 print:hidden"><ActionLink href={order.closed_at?"/purchases/orders?closed=yes":"/purchases/orders"}>Back to orders</ActionLink>
      <PrintInvoice label="Print purchase order"/>{!order.closed_at&&!order.receipt_count&&<ActionLink href={`/purchases/orders/${id}/edit`}>Edit draft</ActionLink>}{!order.closed_at&&order.remaining.length>0 && <ActionLink href={`/purchases/goods-received/new?order=${id}`} primary>Receive items</ActionLink>}</div>
    {order.group_code && <p className="rounded-lg bg-primary/8 p-3 text-sm"><strong>Batch {order.group_code}</strong>{order.group_name ? ` · ${order.group_name}` : ""}</p>}
    <LedgerTable title="Purchase order lines" columns={["Medicine","SKU","Unit","Quantity","Price per unit","Line total","Remaining"]}
      rows={order.items.map(i=>{
        const m=catalog.medicines.find(m=>m.id===i.medicineId);
        return [i.medicineName??m?.name??i.medicineId,i.sku??m?.sku??"—",i.unit??m?.base_unit??"—",
          i.quantity,money(i.unitPrice??null),money(itemTotal([i])),order.remaining.find(r=>r.medicineId===i.medicineId)?.quantity??0];
      })}/>
    <section className={panelStyle}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PurchaseStatus value={order.closed_at?(order.close_action==="delete"?"Deleted":"Revoked"):order.remaining.length===0?"Received":order.receipt_count?"Part received":"Open"}/>
        <p className="text-right font-semibold">Grand total {money(itemTotal(order.items))}</p>
      </div>
      {!order.closed_at&&order.remaining.length>0&&<PurchaseChange id={id} version={order.version} allowDelete={!order.receipt_count}/>}
    </section>
    {receipts.length>0&&<section className={panelStyle}><h2 className="font-semibold">Goods received</h2>
      <LedgerTable title="Goods received for order" columns={["Receipt","Warehouse","Posted","Units","Total","Status"]}
        rows={receipts.map(r=>[<Link key="receipt" href={`/purchases/all/${r.id}`} className="text-primary underline">{r.reference}</Link>,r.warehouse,
          formatDateTime(r.posted_at),r.units,formatCurrency(r.total,r.currency),<PurchaseStatus key="status" value={r.status}/>])}/>
    </section>}
    <section className={panelStyle}><h2 className="font-semibold">Order history</h2>
      <LedgerTable title="Order history" columns={["Date","Action","Reference","Total","Details"]}
        rows={history.map(h=>[formatDateTime(h.posted_at),h.action,h.reference,money(h.total),<details key={h.posted_at} className="whitespace-normal"><summary className="cursor-pointer">View snapshot{h.reason?" and reason":""}</summary>
          {h.reason&&<p className="my-2 text-sm">{h.reason}</p>}
          <ul className="my-2 space-y-1">{h.items.map(line=><li key={line.medicineId}>{line.medicineName??line.sku??line.medicineId} · {line.quantity} × {money(line.unitPrice??null)}</li>)}</ul></details>])}/>
    </section>
  </main>;
}
