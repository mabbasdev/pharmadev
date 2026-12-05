import Link from "@/components/ui/feature-link";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { formatDateTime } from "@/lib/utils";
import { requireInventoryProject,pageOffset } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "@/app/(dashboard)/inventory/_ledger/ui";
import { PurchaseActions } from "../purchase-controls";

export default async function Page({searchParams}:{searchParams:Promise<{page?:string;q?:string}>}){
  await requireInventoryProject();
  const search=await searchParams,offset=pageOffset(search.page);
  const q=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const receipts=await readInventoryDocuments("receipt",undefined,offset,{query:q});
  const url=(page:number)=>`?${new URLSearchParams({q,page:String(page)})}`;
  return <main className="space-y-5">
    <Header title="Goods Received" description="Supplier deliveries and opening stock." actions={<ActionLink primary href="/purchases/goods-received/new">New receipt</ActionLink>}/>
    <form className="flex gap-3 rounded-xl border bg-card p-4">
      <SearchInput className="flex-1" name="q" defaultValue={q} placeholder="Search receipt, supplier document, supplier or warehouse"/>
      <Button type="submit" variant="outline">Apply</Button>
    </form>
    <LedgerTable title="Goods received" columns={["Receipt","Received date","Supplier / vendor","Warehouse","Type","Actions"]}
      rows={receipts.slice(0,50).map(row=>{
        const href=`/purchases/goods-received/${row.id}`;
        return [<Link key="ref" href={href} className="font-semibold text-primary hover:underline">{row.reference||row.id.slice(0,8)}</Link>,
          row.received_on||formatDateTime(row.posted_at),row.supplier??"—",row.warehouse,row.receipt_mode==="purchase"?"Supplier receipt":"Opening stock",
          <PurchaseActions key="actions" href={href}/>];
      })}/>
    <div className="flex gap-2">{offset>0&&<ActionLink href={url(offset/50)}>Previous</ActionLink>}
      {receipts.length>50&&<ActionLink href={url(offset/50+2)}>Next</ActionLink>}</div>
  </main>;
}
