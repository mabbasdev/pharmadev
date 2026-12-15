import { z } from "zod";
import { requireWorkspace } from "@/lib/auth/access";
import { readSellers } from "@/lib/sellers/data";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { readSaleColumns } from "@/lib/inventory/sales";
import { pageOffset, requireInventoryProject } from "../inventory/_ledger/page-data";
import { SalesList } from "./sales-list";

export type SalesSearch = Promise<{ q?:string; status?:string; page?:string; seller?:string; pricing?:string }>;

export async function SalesListPage({invoices,history=false,searchParams}: {invoices:boolean;history?:boolean;searchParams:SalesSearch}) {
  await requireInventoryProject();
  const {seller:isSeller}=await requireWorkspace();
  const search=await searchParams;
  const query=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const status=typeof search.status==="string"&&["Paid","Partial","Unpaid","Partially refunded","Refunded","Revised"].includes(search.status)?search.status:"";
  const pricing=search.pricing==="regular"||search.pricing==="warranty"?search.pricing:undefined;
  const offset=pageOffset(search.page);
  const seller=isSeller?undefined:z.uuid().safeParse(search.seller).data;
  const [rows,hidden,sellers]=await Promise.all([readInventoryDocuments("sale",undefined,offset,{query,status,history,seller,pricing}),invoices||history?[]:readSaleColumns(),isSeller?[]:readSellers()]);
  return <SalesList restricted={isSeller} seller={seller??""} sellers={sellers.map(s=>({id:s.id,name:s.name}))} rows={rows.slice(0,50)} invoices={invoices} history={history} hidden={hidden} page={offset/50+1}
    more={rows.length>50} query={query} status={status} pricing={pricing??""}/>;
}
