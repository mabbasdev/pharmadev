import { z } from "zod";
import { readCustomerDirectory } from "@/lib/inventory/shop";
import { PeriodFilter } from "@/components/ui/period-filter";
import { formatCurrency } from "@/lib/utils";
import { readRange,rangeQuery } from "@/lib/business-period";
import { readAccount,pageSize } from "@/lib/reporting/data";
import { readTransactionColumns } from "@/lib/reporting/preferences";
import { Header,panelStyle } from "../../inventory/_ledger/ui";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { ExportButtons,ReportPagination,reportPageNumber,type ReportSearch } from "../../reports/report-controls";
import { AccountTable } from "./account-table";

export async function AccountActivity({path,search,customer}:{path:string;search:ReportSearch;customer?:string}){
  const project=await requireInventoryProject();
  const range=readRange(search,customer?"all":path.startsWith("/reports/")?"custom":"month"),page=reportPageNumber(search.page);
  const order=search.order==="asc"?"asc":"desc";
  const selected=customer??z.uuid().safeParse(search.customer).data;
  const query=rangeQuery(range);query.set("order",order);
  if(selected&&!customer)query.set("customer",selected);
  const exportQuery=new URLSearchParams(query);
  if(selected)exportQuery.set("customer",selected);
  const [{rows,totals},hidden,directory]=await Promise.all([
    readAccount(range,{customer:selected,order,offset:(page-1)*pageSize,limit:pageSize+1}),readTransactionColumns(),
    customer?null:readCustomerDirectory(false,true),
  ]);
  return <section className="space-y-5">
    <Header title={customer?"Transactions":path.startsWith("/reports")?"Customer Report":"Customer Transactions"}
      description="Invoices, collections, credits and balances in Pakistan time."
      actions={<ExportButtons path="/reports/customers/download" query={exportQuery.toString()}/>}/>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {([["Transactions",totals.count],["Opening balance",totals.opening],["Invoiced",totals.invoices],["Payments received",totals.payments],["Credits issued",totals.credits],["Refunds paid",totals.payouts],["Closing balance",totals.closing],["Pending to receive",totals.receivable],["Pending to refund",totals.refundable]] as const)
        .map(([label,value])=><article key={label} className="rounded-xl border bg-card p-4"><p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 text-xl font-bold">{typeof value==="number"?value:formatCurrency(value,project.currency)}</p></article>)}
    </div>
    <section className={panelStyle}><PeriodFilter key={query.toString()} path={path} range={range} defaultOrder={order}
      customer={selected??"all"} customerChoices={directory?.customers.map(item=>({value:item.id,label:item.name+(item.archived_at?" (archived)":"")}))}/></section>
    <AccountTable rows={rows.slice(0,pageSize)} hiddenColumns={hidden} individual={!!customer}/>
    <ReportPagination path={path} query={query.toString()} page={page} more={rows.length>pageSize}/>
  </section>;
}
