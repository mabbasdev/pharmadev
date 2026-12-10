import { DownloadPurchaseDocument } from "../../download-document";
import { purchaseReturnData } from "../../purchase-document-data";
import { returnDispositions } from "@/lib/inventory/purchase-deliveries";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { ReturnActions } from "../return-actions";
import { notFound } from "next/navigation";
import { readPurchaseReturns,readPurchaseHistory } from "@/lib/inventory/purchases";
import { allDocumentMovements } from "../../../inventory/_ledger/documents";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "../../../inventory/_ledger/ui";
import { PurchaseSettlementForm,PurchaseStatus } from "../../purchase-controls";

export default async function Page({params}:{params:Promise<{id:string}>}){
  const {id}=await params;await requireInventoryProject(id);
  const [[returned],refunds,items]=await Promise.all([readPurchaseReturns(id),readPurchaseHistory(id),allDocumentMovements(id)]);
  if(!returned)notFound();
  const document=await purchaseReturnData(returned,items);
  const money=(value:string)=>formatCurrency(value,returned.currency);
  return <main className="space-y-5">
    <Header title={returned.reference} description={`${returned.revoked?"Purchase revocation":"Purchase return"} · ${returned.supplier}`}
      actions={<><DownloadPurchaseDocument data={{...document,documentNote:returned.reason}}/><ReturnActions id={id} reason={returned.reason} share={documentShareUrl("purchase-return",id)} outstanding={Number(returned.balance)>0}/><ActionLink href="/purchases/returns">All returns</ActionLink><ActionLink href={`/purchases/all/${returned.purchase_id}`}>Original purchase</ActionLink></>}/>
    <section className={panelStyle}><PurchaseStatus value={returned.status}/><p>{returned.reason}</p>
      <dl className="grid gap-3 sm:grid-cols-3">{[["Supplier credit",returned.amount],["Refund received",returned.paid],["Refund outstanding",returned.balance]].map(([label,value])=>
        <div className="rounded-lg border p-3" key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-semibold">{money(value)}</dd></div>)}</dl>
      {returned.disposition&&returned.order_id&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
        <p className="text-sm">Purchase order decision <strong>{returnDispositions[returned.disposition].label}</strong></p>
        <ActionLink href={`/purchases/orders/${returned.order_id}`}>View purchase order</ActionLink>
      </div>}
      <LedgerTable title="Returned medicines" columns={["Medicine","Lot","Units returned"]}
        rows={items.map(item=>[item.medicine,item.lot||"—",Math.abs(item.delta)])}/>
    </section>
    <section className={panelStyle}><h2 className="font-semibold">Refund history</h2>
      <LedgerTable title="Refunds received" columns={["Date","Method","Amount"]} rows={refunds.map(r=>[formatDateTime(r.posted_at),r.method,money(r.amount)])}/>
      {Number(returned.balance)>0&&<PurchaseSettlementForm id={id} limit={returned.balance} refund/>}
    </section>
  </main>;
}
