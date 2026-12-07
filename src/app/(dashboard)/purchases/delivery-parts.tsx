import Link from "@/components/ui/feature-link";
import type { PurchaseDraft } from "@/lib/inventory/ledger-types";
import type { Purchase } from "@/lib/inventory/purchases";
import { deliverySuffix,purchaseProgress } from "@/lib/inventory/purchase-deliveries";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { formatCurrency } from "@/lib/utils";
import { ActionLink,LedgerTable,panelStyle } from "../inventory/_ledger/ui";
import { PurchaseStatus } from "./purchase-controls";

export function receiptSeries(reference:string){
  return "GR-"+reference.replace(/^PO[- ]*/i,"");
}

export function DeliveryParts({order,receipts}:{order:PurchaseDraft;receipts:Purchase[]}){
  const progress=purchaseProgress(order);
  const money=(amount:string)=>formatCurrency(amount,order.currency);
  const group=receiptSeries(order.reference);
  const rows=receipts.slice().sort((a,b)=>(a.part??0)-(b.part??0)).map(receipt=>[
    `${order.reference}-${deliverySuffix(receipt.part??1)}`,
    <Link key="receipt" href={`/purchases/goods-received/${receipt.id}`} className="text-primary hover:underline">{receipt.reference}</Link>,
    receipt.units,money(receipt.total),money(receipt.paid),money(receipt.balance),
    <PurchaseStatus key="delivery" value={receipt.revoked?"Revoked":"Received"}/>,
    <PurchaseStatus key="payment" value={receipt.status}/>,
    <Link key="details" href={`/purchases/all/${receipt.id}`} className="font-medium text-primary hover:underline">Purchase details</Link>,
  ]);
  const pending=!order.closed_at&&progress.remaining>0;
  const pendingValue=money(itemTotal(order.remaining)??"0");
  return <section id="deliveries" className={panelStyle}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-semibold">{group} delivery schedule</h2><p className="mt-1 text-sm text-muted-foreground">Posted deliveries and items still expected for {order.reference}.</p></div>
      <PurchaseStatus value={progress.receiving}/>
    </div>
    <LedgerTable title="Delivery parts" columns={["Order part","Goods receipt","Units","Value","Paid","Posted balance","Receiving","Payment","Actions"]} rows={[
      ...rows,
      ...(pending?[[`${order.reference}-${progress.pendingPart}`,order.receipt_count?`${group}-${progress.pendingPart} (planned)`:`Full: ${group} · Partial: ${group}-A`,progress.remaining,pendingValue,money("0"),"—",
        <PurchaseStatus key="waiting" value="Awaiting delivery"/>,<PurchaseStatus key="payment" value="Unpaid"/>,
        <ActionLink key="post" href={`/purchases/goods-received/new?order=${order.id}`}>Receive goods</ActionLink>]]:[]),
    ]}/>
    {pending&&<p className="text-sm text-muted-foreground">The planned part shows the remaining quantities at the order price. Posting the delivery creates the actual stock and supplier balance.</p>}
  </section>;
}
