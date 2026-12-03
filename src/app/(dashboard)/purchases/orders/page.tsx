import { readPurchaseDrafts } from "@/lib/inventory/ledger";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import Link from "@/components/ui/feature-link";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "@/app/(dashboard)/inventory/_ledger/ui";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { PurchaseActions,PurchaseStatus } from "../purchase-controls";

export default async function Page({searchParams}:{searchParams:Promise<{q?:string;closed?:string}>}) {
  await requireInventoryProject();const search=await searchParams;const q=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const closed=search.closed==="yes";
  const orders=(await readPurchaseDrafts()).filter(o=>Boolean(o.closed_at)===closed&&[o.reference,o.supplier,o.group_code??""].some(value=>value.toLowerCase().includes(q.toLowerCase())));
  return <main className="space-y-5"><Header title={closed?"Closed Purchase Orders":"Purchase Orders"} description="Review order quantities, costing and goods receipts."
    actions={<><ActionLink href={closed?"/purchases/orders":"/purchases/orders?closed=yes"}>{closed?"Current orders":"Revoked and deleted"}</ActionLink>
      <ActionLink href="/purchases/orders/new" primary>New purchase order</ActionLink></>}/>
    <form className="flex gap-3 rounded-xl border bg-card p-4">
      {closed&&<input type="hidden" name="closed" value="yes"/>}<SearchInput name="q" defaultValue={q} placeholder="Search order, supplier or batch"/><Button>Search</Button>
    </form>
    <LedgerTable title="Purchase orders" columns={["Order","Supplier","Created","Ordered units","Remaining","Grand total","Status","Actions"]}
      rows={orders.map(o=>{
        const href=`/purchases/orders/${o.id}`,total=itemTotal(o.items);
        const status=o.closed_at?(o.close_action==="delete"?"Deleted":"Revoked"):o.remaining.length===0?"Received":o.receipt_count?"Part received":"Open";
        return [<Link key="order" href={href} className="font-semibold text-primary hover:underline">{o.reference}{o.group_code&&<span className="block text-xs text-muted-foreground">{o.group_code}</span>}</Link>,
          o.supplier,formatDateTime(o.created_at),o.items.reduce((n,i)=>n+i.quantity,0),o.remaining.reduce((n,i)=>n+i.quantity,0),total===null?"—":formatCurrency(total,o.currency),
          <PurchaseStatus key="status" value={status}/>,<PurchaseActions key="actions" href={href} edit={!o.closed_at&&!o.receipt_count?href+"/edit":undefined}
            receive={!o.closed_at&&o.remaining.length?`/purchases/goods-received/new?order=${o.id}`:undefined} returns={!o.closed_at&&o.remaining.length?href+"#changes":undefined}/>];
      })}/>
  </main>;
}
