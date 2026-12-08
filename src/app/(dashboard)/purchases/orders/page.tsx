import { purchaseProgress } from "@/lib/inventory/purchase-deliveries";
import { readPurchaseDrafts } from "@/lib/inventory/ledger";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { formatCurrency } from "@/lib/utils";
import Link from "@/components/ui/feature-link";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header } from "@/app/(dashboard)/inventory/_ledger/ui";
import { SearchInput } from "@/components/ui/search-input";
import { cookies } from "next/headers";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { Button } from "@/components/ui/button";
import { PurchaseActions,PurchaseColumnsTable,PurchaseStatus } from "../purchase-controls";

export default async function Page({searchParams}:{searchParams:Promise<{q?:string;closed?:string;state?:string;columns?:string}>}) {
  await requireInventoryProject();const search=await searchParams;const q=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const closed=search.closed==="yes";
  const orders=(await readPurchaseDrafts()).filter(o=>Boolean(o.closed_at)===closed&&[o.reference,o.supplier,o.group_code??"",...o.receipts.map(r=>r.reference)].some(value=>value.toLowerCase().includes(q.toLowerCase())));
  const statusOf=(o:typeof orders[number])=>purchaseProgress(o).receiving;
  const states=closed?["Closed after return","Revoked","Deleted"]:["Open","Partially received","Received"];
  const state=states.includes(search.state??"")?search.state!:"all";
  const preference=search.columns??(await cookies()).get("pharmadev_order_columns")?.value??"";
  let selected=preference;
  try{selected=decodeURIComponent(preference);}catch{}
  const query=new URLSearchParams({q,state,...(closed?{closed:"yes"}:{})});
  const visible=orders.filter(o=>state==="all"||statusOf(o)===state);
  return <main className="space-y-5"><Header title={closed?"Closed Purchase Orders":"Purchase Orders"} description="Review order quantities, costing and goods receipts."
    actions={<><ActionLink href={closed?"/purchases/orders":"/purchases/orders?closed=yes"}>{closed?"Current orders":"Closed orders"}</ActionLink>
      <ActionLink href="/purchases/orders/new" primary>New purchase order</ActionLink></>}/>
    <form className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[minmax(12rem,1fr)_12rem_auto]">
      {closed&&<input type="hidden" name="closed" value="yes"/>}<SearchInput name="q" defaultValue={q} placeholder="Search order, supplier or batch"/><CatalogSelect name="state" label="Order status" defaultValue={state} items={[{value:"all",label:"All order statuses"},...states.map(value=>({value,label:value}))]}/><Button>Apply filters</Button>
    </form>
    <PurchaseColumnsTable title="Purchase orders" preference="pharmadev_order_columns" query={query.toString()} selection={selected} required={["Receiving","Payment","Goods receipts"]} drafts={visible.map(o=>!o.closed_at&&!o.receipt_count?{id:o.id,version:o.version}:null)} columns={["Order","Supplier","Order date","Ordered units","Remaining","Grand total","Receiving","Payment","Goods receipts","Actions"]}
      rows={visible.map(o=>{
        const href=`/purchases/orders/${o.id}`,total=itemTotal(o.items);
        const state=purchaseProgress(o);
        return [<Link key="order" href={href} className="font-semibold text-primary hover:underline">{o.reference}{o.group_code&&<span className="block text-xs text-muted-foreground">{o.group_code}</span>}</Link>,
          o.supplier,o.ordered_on,state.ordered,state.remaining,total===null?"—":formatCurrency(total,o.currency),
          <PurchaseStatus key="status" value={state.receiving}/>,<PurchaseStatus key="payment" value={state.payment}/>,<div key="receipts" className="flex max-w-56 flex-wrap gap-x-2 gap-y-1">{o.receipts.map(r=><Link key={r.id} className="text-primary hover:underline" href={`/purchases/goods-received/${r.id}`}>{r.reference}</Link>)}</div>,<PurchaseActions key="actions" href={href} edit={!o.closed_at&&(!o.receipt_count||o.remaining.length)?href+"/edit":undefined}
            receive={!o.closed_at&&o.remaining.length?`/purchases/goods-received/new?order=${o.id}`:undefined} revoke={!o.closed_at&&o.remaining.length?href+"?operation=revoke#changes":undefined} restore={o.closed_at?{id:o.id,version:o.version}:undefined} draft={!o.closed_at&&!o.receipt_count?{id:o.id,version:o.version}:undefined}/>];
      })}/>
  </main>;
}
