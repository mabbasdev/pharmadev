import { requireWorkspace } from "@/lib/auth/access";
import { readSellers } from "@/lib/sellers/data";
import { cookies } from "next/headers";
import { z } from "zod";
import Link from "@/components/ui/feature-link";
import { formatCurrency } from "@/lib/utils";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { readReviewRows,reviewColumns } from "@/lib/reporting/qa-returns";
import { requireInventoryProject,pageOffset } from "../inventory/_ledger/page-data";
import { ActionLink,Header } from "../inventory/_ledger/ui";
import { PurchaseActions,PurchaseColumnsTable,PurchaseStatus } from "../purchases/purchase-controls";
import { ReturnActions } from "../purchases/returns/return-actions";
import { ExportButtons } from "./report-controls";
import { ReviewFilters } from "./review-filters";

export type ReturnSearch=Promise<{page?:string;q?:string;status?:string;columns?:string;sale?:string;seller?:string}>;

export async function ReturnReview({purchase,searchParams}:{purchase:boolean;searchParams:ReturnSearch}){
  await requireInventoryProject();
  const search=await searchParams;
  const path=purchase?"/purchases/returns":"/sales/returns";
  const kind=purchase?"purchase-returns":"sales-returns";
  const title=purchase?(search.status==="Outstanding refunds"?"Supplier Refunds Due":"Purchase Returns"):"Sales Returns";
  const columns=reviewColumns(kind);
  const preference=purchase?"pharmadev_purchase_return_columns":"pharmadev_sales_return_columns";
  const selection=(typeof search.columns==="string"?search.columns:undefined)??(await cookies()).get(preference)?.value??columns.join(",");
  const q=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const statuses=purchase?["Outstanding refunds","Credit only","Refund due","Partially refunded","Refunded"]:["Item refund","Sale reversal"];
  const status=statuses.includes(search.status??"")?search.status!:"";
  const offset=pageOffset(search.page);
  const sale=purchase?undefined:z.uuid().safeParse(search.sale).data;
  const access=await requireWorkspace();
  const seller=purchase||access.seller?undefined:z.uuid().safeParse(search.seller).data;
  const [rows,sellers]=await Promise.all([readReviewRows(kind,{q,status,offset,sale,seller}),purchase||access.seller?[]:readSellers()]);
  const query=new URLSearchParams({columns:selection});
  if(q)query.set("q",q);
  if(status)query.set("status",status);
  if(seller)query.set("seller",seller);
  if(sale)query.set("sale",sale);
  const pageHref=(page:number)=>`${path}?${new URLSearchParams([...query,["page",String(page)]])}`;
  return <main className="space-y-5">
    <Header title={title} description={purchase?"Supplier credits and refunds received.":"Item refunds and sale reversals."}
      actions={<ExportButtons path={path+"/export"} query={query.toString()}/>}/>
    <PurchaseColumnsTable toolbar={<ReviewFilters embedded path={path} q={q} status={status} query={query.toString()} statuses={statuses} sellers={sellers.map(s=>({id:s.id,name:s.name}))}/>} title={title} preference={preference} preferencePath={path} query={query.toString()} selection={selection}
      columns={[...columns,"Actions"]} rows={rows.slice(0,50).map(row=>{
        const currency=String(row.cells[columns.indexOf("Currency")]??"PKR");
        return [...row.cells.map((value,index)=>{
          if(index===0)return <Link key="reference" href={row.href} className="font-semibold text-primary hover:underline">{value}</Link>;
          if(columns[index]==="Status")return <PurchaseStatus key="status" value={String(value)}/>;
          if(columns[index]==="Customer"&&row.customerId&&!access.seller)return <Link key="customer" href={`/customers/all/${row.customerId}`} className="text-primary hover:underline">{value}</Link>;
          if(["Credit","Payout","Refund received","Refund outstanding"].includes(columns[index]))return formatCurrency(Number(value),currency);
          return value;
        }),purchase?<ReturnActions key="actions" id={row.id} reason={row.reason??""} share={documentShareUrl("purchase-return",row.id)} outstanding={row.outstanding}/>
          :<PurchaseActions key="actions" href={row.href}/>];
      })}/>
    <nav className="flex gap-2" aria-label="Return pages">
      {offset>0&&<ActionLink href={pageHref(offset/50)}>Previous</ActionLink>}
      {rows.length>50&&<ActionLink href={pageHref(offset/50+2)}>Next</ActionLink>}
    </nav>
  </main>;
}
