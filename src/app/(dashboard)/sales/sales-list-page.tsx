import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { readSaleColumns } from "@/lib/inventory/sales";
import { pageOffset, requireInventoryProject } from "../inventory/_ledger/page-data";
import { SalesList } from "./sales-list";

export type SalesSearch = Promise<{ q?:string; status?:string; page?:string }>;

export async function SalesListPage({invoices,history=false,searchParams}: {invoices:boolean;history?:boolean;searchParams:SalesSearch}) {
  await requireInventoryProject();
  const search=await searchParams;
  const query=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const status=typeof search.status==="string"&&["Paid","Partial","Unpaid","Partially refunded","Refunded","Revised"].includes(search.status)?search.status:"";
  const offset=pageOffset(search.page);
  const [rows,hidden]=await Promise.all([readInventoryDocuments("sale",undefined,offset,{query,status,history}),invoices||history?[]:readSaleColumns()]);
  return <SalesList rows={rows.slice(0,50)} invoices={invoices} history={history} hidden={hidden} page={offset/50+1}
    more={rows.length>50} query={query} status={status}/>;
}
