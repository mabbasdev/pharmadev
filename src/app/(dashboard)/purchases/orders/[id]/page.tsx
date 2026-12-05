import Link from "@/components/ui/feature-link";
import { readOrderAccount,readOrderHistory,readPurchases } from "@/lib/inventory/purchases";
import { OrderSettlement,PurchaseChange,PurchaseStatus } from "../../purchase-controls";
import { notFound } from "next/navigation";
import { readPurchaseDrafts } from "@/lib/inventory/ledger";
import { readCatalog } from "@/lib/inventory/catalog";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { PurchaseOrderDocumentControls } from "./document-controls";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params; await requireInventoryProject(id);
  const [[order],catalog,history,receipts,account]=await Promise.all([readPurchaseDrafts(id),readCatalog(undefined,true),readOrderHistory(id),readPurchases(null,"","","",null,0,id),readOrderAccount(id)]);
  if(!order) notFound();
  const money=(amount:string|null)=>amount===null?"—":formatCurrency(amount,order.currency);
  return <main className="space-y-5"><Header title={order.reference} description={`Purchase order · ${order.supplier} · ${order.ordered_on}`}/>
    <div className="flex flex-wrap gap-2 print:hidden"><ActionLink href={order.closed_at?"/purchases/orders?closed=yes":"/purchases/orders"}>Back to orders</ActionLink>
      <PurchaseOrderDocumentControls order={order}/>{!order.closed_at&&!order.receipt_count&&<ActionLink href={`/purchases/orders/${id}/edit`}>Edit draft</ActionLink>}{!order.closed_at&&order.remaining.length>0 && <ActionLink href={`/purchases/goods-received/new?order=${id}`} primary>Receive items</ActionLink>}</div>
    {order.group_code && <p className="rounded-lg bg-primary/8 p-3 text-sm"><strong>Batch {order.group_code}</strong>{order.group_name ? ` · ${order.group_name}` : ""}</p>}
    {!order.closed_at&&order.remaining.length>0&&<section className={panelStyle}>
      <div><h2 className="font-semibold">Outstanding medicines</h2><p className="text-sm text-muted-foreground">{order.remaining.reduce((n,i)=>n+i.quantity,0)} units left to receive</p></div>
      <LedgerTable title="Outstanding medicines" columns={["Medicine","SKU","Remaining units"]} rows={order.remaining.map(i=>[i.medicineName??catalog.medicines.find(m=>m.id===i.medicineId)?.name??i.medicineId,i.sku??"—",i.quantity])}/>
    </section>}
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
    <section className={panelStyle}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Purchase order balance</h2>
        <PurchaseStatus value={!account.totals.receipts?"Awaiting receipt":Number(account.totals.due)>0?(Number(account.totals.paid)>0?"Partially paid":"Unpaid"):Number(account.totals.total)===Number(account.totals.credit)?"Fully credited":"Paid"}/>
      </div>
      <p className="text-sm text-muted-foreground">The balance is based on posted receipts. Amounts due from the supplier are shown separately.</p>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {([["Received value",account.totals.total],["Payments made",account.totals.paid],["Supplier credits",account.totals.credit],["Refunds received",account.totals.refunded],["Refunds still due",account.totals.refund_due],["Amount payable",account.totals.due]] as const).map(([label,value])=><div key={label} className="rounded-lg border bg-background/50 p-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-semibold">{money(value)}</dd></div>)}
      </dl>
      {account.history.length>0&&<LedgerTable title="Order payments and refunds" columns={["Date","Receipt","Transaction","Method","Amount"]}
        rows={account.history.map(s=>[formatDateTime(s.posted_at),<Link key={s.id} href={s.return_id?`/purchases/returns/${s.return_id}`:`/purchases/all/${s.receipt_id}`} className="text-primary hover:underline">{s.reference}</Link>,s.return_id?"Refund received":"Payment",s.method,money(s.amount)])}/>}
      <OrderSettlement order={id} receipts={receipts.filter(r=>!r.revoked&&Number(r.balance)>0)}/>
    </section>
    {receipts.length>0&&<section className={panelStyle}><h2 className="font-semibold">Goods received</h2>
      <LedgerTable title="Goods received for order" columns={["Receipt","Warehouse","Posted","Units","Total","Balance","Status","Actions"]}
        rows={receipts.map(r=>[<Link key="receipt" href={`/purchases/all/${r.id}`} className="text-primary underline">{r.reference}</Link>,r.warehouse,
          formatDateTime(r.posted_at),r.units,formatCurrency(r.total,r.currency),formatCurrency(r.balance,r.currency),<PurchaseStatus key="status" value={r.status}/>,Number(r.balance)>0?<ActionLink key="pay" href={`/purchases/all/${r.id}#purchase-payment`}>Record payment</ActionLink>:null])}/>
    </section>}
    <section className={panelStyle}><h2 className="font-semibold">Order history</h2>
      <LedgerTable title="Order history" columns={["Date","Action","Reference","Total","Details"]}
        rows={history.map(h=>[formatDateTime(h.posted_at),h.action,h.reference,money(h.total),<details key={h.posted_at} className="whitespace-normal"><summary className="cursor-pointer">View snapshot{h.reason?" and reason":""}</summary>
          {h.reason&&<p className="my-2 text-sm">{h.reason}</p>}
          <ul className="my-2 space-y-1">{h.items.map(line=><li key={line.medicineId}>{line.medicineName??line.sku??line.medicineId} · {line.quantity} × {money(line.unitPrice??null)}</li>)}</ul></details>])}/>
    </section>
  </main>;
}
