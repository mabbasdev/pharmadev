import Link from "@/components/ui/feature-link";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { receiptSeries } from "../delivery-parts";
import { purchaseProgress } from "@/lib/inventory/purchase-deliveries";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { readGoodsReceiptDrafts } from "@/lib/inventory/purchases";
import { formatCurrency } from "@/lib/utils";
import { readInventoryDocuments,readPurchaseDrafts } from "@/lib/inventory/ledger";
import { formatDateTime } from "@/lib/utils";
import { requireInventoryProject,pageOffset } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "@/app/(dashboard)/inventory/_ledger/ui";
import { PurchaseActions,PurchaseStatus } from "../purchase-controls";

export default async function Page({searchParams}:{searchParams:Promise<{page?:string;q?:string}>}){
  await requireInventoryProject();
  const search=await searchParams,offset=pageOffset(search.page);
  const q=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const [receipts,orders,drafts]=await Promise.all([readInventoryDocuments("receipt",undefined,offset,{query:q}),readPurchaseDrafts(),readGoodsReceiptDrafts(undefined,q)]);
  const ordersById=new Map(orders.map(order=>[order.id,order]));
  const tracked=orders.filter(o=>(o.receipt_count||!o.closed_at)&&[o.reference,receiptSeries(o.reference),o.supplier,...o.receipts.map(r=>r.reference)].some(value=>value.toLowerCase().includes(q.toLowerCase())));
  const url=(page:number)=>`?${new URLSearchParams({q,page:String(page)})}`;
  return <main className="space-y-5">
    <Header title="Goods Received" description="Supplier deliveries and opening stock." actions={<ActionLink primary href="/purchases/goods-received/new">New receipt</ActionLink>}/>
    <form className="flex gap-3 rounded-xl border bg-card p-4">
      <SearchInput className="flex-1" name="q" defaultValue={q} placeholder="Search receipt, supplier document, supplier or warehouse"/>
      <Button type="submit" variant="outline">Apply</Button>
    </form>
    {drafts.length>0&&<section className={panelStyle}>
      <h2 className="font-semibold">Unreceived receipt drafts</h2>
      <LedgerTable title="Unreceived receipt drafts" columns={["Receipt","Purchase order","Warehouse","Units","Status","Actions"]}
        rows={drafts.map(d=>[d.reference||"Automatic reference on posting",d.order_reference??"—",d.warehouse??"—",d.units,
          <PurchaseStatus key="status" value="Draft · unpaid"/>,
          <ActionLink key="review" href={`/purchases/goods-received/drafts/${d.id}`}>Review draft</ActionLink>])}/>
    </section>}
    {tracked.length>0&&<section className={panelStyle}>
      <h2 className="font-semibold">Purchase order deliveries</h2>
      <LedgerTable title="Purchase order deliveries" columns={["Delivery schedule","Purchase order","Supplier","Remaining units","Remaining value","Receiving","Payment"]} rows={tracked.map(o=>{
        const status=purchaseProgress(o);
        return [<Link key="series" href={`/purchases/orders/${o.id}#deliveries`} className="text-primary hover:underline">{receiptSeries(o.reference)}</Link>,
          <Link key="order" href={`/purchases/orders/${o.id}`} className="text-primary hover:underline">{o.reference}</Link>,o.supplier,status.remaining,
          o.closed_at?"—":formatCurrency(itemTotal(o.remaining)??"0",o.currency),<PurchaseStatus key="receiving" value={status.receiving}/>,<PurchaseStatus key="payment" value={status.payment}/>];
      })}/>
    </section>}
    <LedgerTable title="Goods received" columns={["Receipt","Purchase order","Received date","Supplier / vendor","Warehouse","Type","Status","Actions"]}
      rows={receipts.slice(0,50).map(row=>{
        const href=`/purchases/goods-received/${row.id}`;
        const order=row.order_id?ordersById.get(row.order_id):null;
        return [<Link key="ref" href={href} className="font-semibold text-primary hover:underline">{row.reference||row.id.slice(0,8)}</Link>,
          order&&<Link key="order" href={`/purchases/orders/${order.id}`} className="text-primary hover:underline">{order.reference}</Link>,
          row.received_on||formatDateTime(row.posted_at),row.supplier??"—",row.warehouse,row.receipt_mode==="purchase"?"Supplier receipt":"Opening stock",
          <PurchaseStatus key="status" value={row.receipt_revoked?"Revoked":"Posted"}/>,
          <PurchaseActions key="actions" href={href}/>];
      })}/>
    <div className="flex gap-2">{offset>0&&<ActionLink href={url(offset/50)}>Previous</ActionLink>}
      {receipts.length>50&&<ActionLink href={url(offset/50+2)}>Next</ActionLink>}</div>
  </main>;
}
