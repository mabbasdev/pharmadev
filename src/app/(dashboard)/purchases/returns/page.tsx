import { readPurchaseReturns } from "@/lib/inventory/purchases";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import Link from "@/components/ui/feature-link";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { requireInventoryProject,pageOffset } from "../../inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "../../inventory/_ledger/ui";
import { PurchaseStatus } from "../purchase-controls";

export default async function Page({searchParams}:{searchParams:Promise<{q?:string;page?:string}>}){
  await requireInventoryProject();const search=await searchParams,q=search.q?.slice(0,160)??"",offset=pageOffset(search.page);
  const rows=await readPurchaseReturns(null,null,q,offset);
  return <main className="space-y-5"><Header title="Purchase Returns" description="Supplier credits, recorded refunds and revoked purchases."
    actions={<ActionLink href="/purchases/all">Find a purchase to return</ActionLink>}/>
    <form className="flex gap-3 rounded-xl border bg-card p-4"><SearchInput name="q" defaultValue={q} placeholder="Find a return, purchase, or supplier"/><Button>Search</Button></form>
    <LedgerTable title="Purchase returns" columns={["Return","Purchase","Supplier","Posted","Reason","Credit","Refund received","Status"]}
      rows={rows.slice(0,50).map(r=>[<Link key="return" href={`/purchases/returns/${r.id}`} className="font-semibold text-primary hover:underline">{r.reference}</Link>,
        <Link key="purchase" href={`/purchases/all/${r.purchase_id}`} className="hover:underline">{r.purchase_reference}</Link>,r.supplier,
        formatDateTime(r.posted_at),r.reason,formatCurrency(r.amount,r.currency),formatCurrency(r.paid,r.currency),<PurchaseStatus key="status" value={r.status}/>])}/>
    <div className="flex gap-2">{offset>0&&<ActionLink href={`?q=${encodeURIComponent(q)}&page=${offset/50}`}>Previous</ActionLink>}
    {rows.length>50&&<ActionLink href={`?q=${encodeURIComponent(q)}&page=${offset/50+2}`}>Next</ActionLink>}</div>
  </main>;
}
