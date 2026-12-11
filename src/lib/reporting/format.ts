import type { AccountRow,AccountTotals,OperationRow,ReportKind } from "./data";
import { formatCurrency } from "@/lib/utils";

export type ReportTable={columns:string[];rows:(string|number|null)[][];links?:string[];emptyMessage?:string};
export function accountTable(rows:AccountRow[],formatted=false):ReportTable {
  const amount=(value:string,currency:string)=>formatted?formatCurrency(value,currency):Number(value);
  return {columns:["Date (PKT)","Reference","Customer","Type","Method","Currency","Debit","Credit","Balance"],
    rows:rows.map(r=>[r.posted,r.reference,r.customer,r.kind,r.method,r.currency,amount(r.debit,r.currency),amount(r.credit,r.currency),amount(r.balance,r.currency)])};
}
export function operationTable(kind:Exclude<ReportKind,"customers">,rows:OperationRow[],formatted=false):ReportTable {
  const money=(value:string,currency:string)=>formatted?formatCurrency(value,currency):Number(value);
  const columns=["Date (PKT)","Reference","Type","Warehouse"];
  if(kind==="inventory")return {columns:[...columns,"Medicine","Lot","Seller","Quantity change"],
    rows:rows.map(r=>[r.posted,r.reference,r.kind.replaceAll("_"," "),r.warehouse,r.detail,r.lot,r.seller_name??null,Number(r.quantity)])};
  if(kind==="purchases")return {columns:[...columns,"Supplier","Currency","Purchase amount"],
    rows:rows.map(r=>[r.posted,r.reference,r.kind,r.warehouse,r.detail,r.currency,money(r.purchases,r.currency)])};
  return {columns:[...columns,"Customer","Currency","Net revenue"],
    rows:rows.map(r=>[r.posted,r.reference,r.kind,r.warehouse,r.detail,r.currency,money(r.net,r.currency)])};
}
export function accountSummary(totals:AccountTotals) {
  return [["Opening balance",Number(totals.opening)],["Invoiced",Number(totals.invoices)],["Collected",Number(totals.payments)],
    ["Credits issued",Number(totals.credits)],["Refunds paid",Number(totals.payouts)],["Closing balance",Number(totals.closing)],["Pending to receive",Number(totals.receivable)],["Pending to refund",Number(totals.refundable)]] as [string,number][];
}
