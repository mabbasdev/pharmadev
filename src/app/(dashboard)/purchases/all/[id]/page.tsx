import { InvoiceContent } from "../../../sales/invoice-content";
import { purchaseInvoiceData } from "../../purchase-document-data";
import { DownloadPurchaseDocument } from "../../download-document";
import { deliverySuffix } from "@/lib/inventory/purchase-deliveries";
import { notFound } from "next/navigation";
import Link from "@/components/ui/feature-link";
import { readPurchases,readPurchaseLines,readPurchaseHistory,readPurchaseReturns } from "@/lib/inventory/purchases";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "../../../inventory/_ledger/ui";
import { PurchaseChange,PurchaseSettlementForm,PurchaseStatus } from "../../purchase-controls";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{operation?:string}>}){
  const {id}=await params;await requireInventoryProject(id);
  const [[purchase],lines,available,payments,returns]=await Promise.all([
    readPurchases(id),readPurchaseLines(id),readPurchaseLines(id,true),readPurchaseHistory(id),readPurchaseReturns(null,id),
  ]);
  if(!purchase)notFound();
  const document=await purchaseInvoiceData(purchase,lines);
  const {operation}=await searchParams;
  const initialOperation=operation==="revoke"||operation==="return"&&available.length?operation:null;
  const money=(value:string|number)=>formatCurrency(value,purchase.currency);
  return <main className="space-y-5">
    <Header title={purchase.reference} description={`${purchase.supplier} · ${purchase.warehouse} · ${formatDateTime(purchase.posted_at)}`}
      actions={<><DownloadPurchaseDocument data={document}/><ActionLink href="/purchases/all">Back to purchases</ActionLink><ActionLink href={`/purchases/goods-received/${id}`}>Goods receipt</ActionLink>
        {purchase.order_id&&<ActionLink href={`/purchases/orders/${purchase.order_id}`}>{purchase.order_reference??"Purchase order"}</ActionLink>}</>}/>
    <div className="flex flex-wrap items-center gap-3">{purchase.order_reference&&purchase.part&&<span className="text-sm font-medium">{purchase.order_reference}-{deliverySuffix(purchase.part)}</span>}<PurchaseStatus value={purchase.status}/>
      <span className="text-sm text-muted-foreground">{purchase.vendor?"Third-party vendor":"Registered supplier"}</span>
      {purchase.supplier_id&&<Link href={`/purchases/suppliers/${purchase.supplier_id}`} className="text-sm font-medium underline">Supplier profile</Link>}</div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[
      ["Gross receipt",purchase.total],["Supplier credits",purchase.credit],["Net purchase cost",purchase.net],["Paid",purchase.paid],["Refunds received",purchase.refunded],["Balance due",purchase.balance],
    ].map(([label,value])=><div className="rounded-xl border bg-card p-4" key={label}><div className="text-sm text-muted-foreground">{label}</div><div className="mt-1 text-lg font-semibold">{money(value)}</div></div>)}</div>
    <details className={panelStyle}>
      <summary className="cursor-pointer font-semibold">Preview purchase invoice</summary>
      <InvoiceContent data={document}/>
    </details>
    <section className={panelStyle}>
      <h2 className="font-semibold">Medicines received</h2>
      <LedgerTable title="Medicines received" columns={["Medicine","SKU","Lot","Received","Returned","Status","Unit cost","Line total"]}
        rows={lines.map(line=>[line.name,line.sku,line.lot||"—",line.units,line.returned,<PurchaseStatus key="status" value={line.returned>=line.units?"Fully returned":line.returned>0?"Partially returned":"Received"}/>,money(line.unit_cost),money(Number(line.unit_cost)*line.units)])}/>
      {!purchase.revoked&&<PurchaseChange key={operation??"manage"} initialOperation={initialOperation} id={id} lines={available} currency={purchase.currency} orderVersion={purchase.open_order_version??undefined}/>}
    </section>
    <section className={panelStyle}><h2 className="font-semibold">Purchase history</h2>
      <LedgerTable title="Payments and credits" columns={["Date","Action","Status / method","Amount","Details"]} rows={[
        [formatDateTime(purchase.posted_at),"Goods received","Posted",money(purchase.total),"—"],
        ...payments.map(p=>[formatDateTime(p.posted_at),"Payment",p.method,money(p.amount),"—"]),
        ...returns.map(r=>[formatDateTime(r.posted_at),r.revoked?"Revoked":"Returned",<PurchaseStatus key={r.id} value={r.status}/>,money(r.amount),
          <Link key="return" href={`/purchases/returns/${r.id}`} className="text-primary underline">{r.reference}</Link>]),
      ]}/>
      {Number(purchase.balance)>0&&<PurchaseSettlementForm id={id} limit={purchase.balance}/>}
    </section>
  </main>;
}
