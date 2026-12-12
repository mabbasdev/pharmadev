import { z } from "zod";
import type { SalesReportFilters,SalesReportRow } from "./data";
import { shipmentLabels, salesEvents,type SalesColumn } from "./sales-columns";
import { formatCurrency } from "@/lib/utils";
import type { ReportTable } from "./format";

export function salesFilters(search:Record<string,string|undefined>):SalesReportFilters {
  return {seller:z.uuid().safeParse(search.seller).data??"all",sort:search.sort==="warehouse"||search.sort==="earliest"?search.sort:"latest",query:typeof search.q==="string"?search.q.trim().slice(0,100):"",warehouse:typeof search.warehouse==="string"&&search.warehouse?search.warehouse.slice(0,80):"all",
    event:salesEvents.some(event=>event===search.event)?search.event!:"all",
    shipment:typeof search.shipment==="string"&&Object.hasOwn(shipmentLabels,search.shipment)?search.shipment:"all"};
}
export function salesTable(rows:SalesReportRow[],columns:SalesColumn[],formatted:boolean,origin=""):ReportTable {
  return {columns,links:rows.map(row=>origin+(row.refund_id?`/sales/returns/${row.refund_id}`:`/sales/invoices/${row.sale_id}`)),
    rows:rows.map(row=>{
      const values:Record<SalesColumn,string|number|null>={
        "Date (PKT)":row.posted,Reference:row.reference,Type:row.kind,Warehouse:row.warehouse,Customer:row.detail,Seller:row.seller_name,Supplier:row.supplier_names,
        Shipment:shipmentLabels[row.shipment as keyof typeof shipmentLabels]??"—",Reason:row.reason||null,Currency:row.currency,
        "Net revenue":formatted?formatCurrency(row.net,row.currency):Number(row.net),
      };
      return columns.map(column=>values[column]);
    })};
}

export function summarizeSales(totals:{currency:string;entries:number;sales:string;credits:string;net:string;tax:string}[]):[string,number][] {
  return [["Entries",totals.reduce((count,row)=>count+row.entries,0)],
    ...totals.flatMap(row=>[
      [`Sales before credits (${row.currency})`,Number(row.sales)],
      [`Credits and reversals (${row.currency})`,Number(row.credits)],
      [`Net revenue (${row.currency})`,Number(row.net)],
      [`Net sales tax (${row.currency})`,Number(row.tax)],
    ] as [string,number][])];
}
