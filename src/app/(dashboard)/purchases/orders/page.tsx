import { readPurchaseDrafts } from "@/lib/inventory/ledger";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page() {
  await requireInventoryProject();
  const orders=await readPurchaseDrafts();
  const showBatch=orders.some(o=>o.group_code);
  return <main className="space-y-5"><Header title="Purchase Orders" description="Review order quantities, costs and receipts."
    actions={<ActionLink href="/purchases/orders/new" primary>New purchase order</ActionLink>}/>
    <LedgerTable title="Purchase orders" columns={["Order","Supplier",...(showBatch?["Batch number"]:[]),"Created","Items","Ordered units","Remaining","Total","Status","Actions"]}
      rows={orders.map(o=>{
        const total=itemTotal(o.items);
        return [o.reference,o.supplier,...(showBatch?[o.group_code??""]:[]),formatDateTime(o.created_at),o.items.length,
          o.items.reduce((n,i)=>n+i.quantity,0),o.remaining.reduce((n,i)=>n+i.quantity,0),
          total===null?"—":formatCurrency(total,o.currency),<span key="status" className="rounded-full bg-primary/8 px-2.5 py-1 text-xs font-medium text-primary">
            {o.remaining.length===0?"Received":o.receipt_count?"Part received":"Open"}</span>,
          <ActionLink key={o.id} href={`/purchases/orders/${o.id}`}>View order</ActionLink>];
      })}/>
  </main>;
}
