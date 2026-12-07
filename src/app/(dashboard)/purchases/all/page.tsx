import { cookies } from "next/headers";
import { readPurchases } from "@/lib/inventory/purchases";
import { deliverySuffix } from "@/lib/inventory/purchase-deliveries";
import { PurchaseOrderSummaries } from "../purchase-order-summaries";
import { readWarehouses } from "@/lib/inventory/ledger";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import Link from "@/components/ui/feature-link";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { requireInventoryProject,pageOffset } from "../../inventory/_ledger/page-data";
import { ActionLink,Header } from "../../inventory/_ledger/ui";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { PurchaseActions,PurchaseColumnsTable,PurchaseStatus } from "../purchase-controls";

const columns=["Purchase","Purchase order","Supplier / vendor","Warehouse","Posted","Units received","Grand total","Paid","Credits","Refunded","Balance","Payment status","Actions"];
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  await requireInventoryProject();
  const search=await searchParams,offset=pageOffset(search.page);
  const q=typeof search.q==="string"?search.q.slice(0,160):"",warehouse=search.warehouse==="all"?"":search.warehouse??"",status=search.status==="all"?"":search.status??"";
  const selection=search.columns??(await cookies()).get("pharmadev_purchase_columns")?.value??"";
  let selected=selection;
  try{selected=decodeURIComponent(selection);}catch{}
  const order=typeof search.order==="string"?search.order:null;
  const [data,warehouses]=await Promise.all([readPurchases(null,q,warehouse,status,null,offset,order),readWarehouses()]);
  const query=new URLSearchParams({q,warehouse,status,...(order?{order}:{}),...(selected?{columns:selected}:{})});
  const visible=order?data:data.slice(0,50);
  return <main className="space-y-5">
    <Header title={status==="pending"?"Pending purchase payments":"All Purchases"} description={status==="pending"?"Unpaid and partially paid receipts with a balance still due.":"Posted goods receipts, supplier credits and payment balances."}
      actions={<ActionLink href="/purchases/goods-received/new" primary>Receive goods</ActionLink>}/>
    {!order&&status!=="pending"&&<PurchaseOrderSummaries query={q} payment={status} hidden={!!warehouse}/> }
    <form className="grid items-center gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-[minmax(14rem,1fr)_12rem_12rem_auto]">
      <SearchInput className="min-w-48 flex-1" name="q" defaultValue={q} placeholder="Search reference, supplier or warehouse"/>
      {order&&<input type="hidden" name="order" value={order}/>}
      {selected&&<input type="hidden" name="columns" value={selected}/>}
      <CatalogSelect label="Warehouse" name="warehouse" defaultValue={warehouse||"all"} items={[{value:"all",label:"All warehouses"},...warehouses.map(w=>({value:w.id,label:w.name}))]}/>
      <CatalogSelect label="Payment status" name="status" defaultValue={status||"all"} items={[{value:"all",label:"All payment statuses"},{value:"pending",label:"Balance due"},...["Paid","Partially paid","Unpaid","Fully credited","Revoked"].map(value=>({value,label:value}))]}/>
      <Button type="submit">Apply filters</Button>
    </form>
    <PurchaseColumnsTable columns={columns} query={query.toString()} selection={selected} required={["Purchase order","Payment status",...(status==="pending"?["Balance"]:[])]} defaults={columns.filter(c=>!["Posted","Credits","Refunded","Units received"].includes(c))} rows={visible.map(p=>{
      const href=`/purchases/all/${p.id}`;const money=(value:string)=>formatCurrency(value,p.currency);
      return [<Link key="ref" className="font-semibold text-primary underline-offset-4 hover:underline" href={href}>{p.reference}</Link>,p.order_id?<div key="order"><Link className="text-primary hover:underline" href={`/purchases/orders/${p.order_id}`}>{p.order_reference}</Link>{p.part&&<span className="block text-xs text-muted-foreground">Part {deliverySuffix(p.part)}</span>}</div>:"No purchase order",
        <span key="supplier">{p.supplier}{p.vendor&&<span className="block text-xs text-muted-foreground">Third-party vendor</span>}</span>,
        p.warehouse,formatDateTime(p.posted_at),p.units,money(p.total),money(p.paid),money(p.credit),money(p.refunded),money(p.balance),
        <PurchaseStatus key="status" value={p.status}/>,<PurchaseActions key="actions" href={href} returns={!p.revoked?href+"?operation=return#changes":undefined} revoke={!p.revoked?href+"?operation=revoke#changes":undefined}/>];
    })}/>
    <div className="flex gap-2">{!order&&offset>0&&<ActionLink href={`?${query}&page=${offset/50}`}>Previous</ActionLink>}
      {!order&&data.length>50&&<ActionLink href={`?${query}&page=${offset/50+2}`}>Next</ActionLink>}</div>
  </main>;
}
