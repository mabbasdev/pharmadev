import Link from "@/components/ui/feature-link";
import { readPurchaseDrafts } from "@/lib/inventory/ledger";
import { purchaseProgress } from "@/lib/inventory/purchase-deliveries";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { formatCurrency } from "@/lib/utils";
import { LedgerTable,panelStyle } from "../inventory/_ledger/ui";
import { PurchaseStatus } from "./purchase-controls";

export async function PurchaseOrderSummaries({query,payment,hidden}:{query:string;payment:string;hidden:boolean}){
  if(hidden)return null;
  const orders=(await readPurchaseDrafts()).filter(o=>o.receipt_count&&
    [o.reference,o.supplier,...o.receipts.map(r=>r.reference)].some(v=>v.toLowerCase().includes(query.toLowerCase())));
  const rows=orders.flatMap(o=>{
    const state=purchaseProgress(o);
    if(payment&&state.payment!==payment)return [];
    return [[<Link key="order" className="text-primary hover:underline" href={`/purchases/orders/${o.id}`}>{o.reference}</Link>,
      o.supplier,<PurchaseStatus key="rcv" value={state.receiving}/>,<PurchaseStatus key="paid" value={state.payment}/>,
      formatCurrency(o.payable,o.currency), o.closed_at?"—":formatCurrency(itemTotal(o.remaining)??"0",o.currency),
      <Link key="receipts" className="text-primary hover:underline" href={`/purchases/all?order=${o.id}`}>View deliveries</Link>]];
  });
  if(!rows.length)return null;
  return <section className={panelStyle}>
    <h2 className="font-semibold">Linked order summaries</h2>
    <LedgerTable title="Linked order summaries" columns={["Order","Supplier","Receiving","Payment","Posted balance","Not yet delivered","Deliveries"]} rows={rows}/>
  </section>;
}
