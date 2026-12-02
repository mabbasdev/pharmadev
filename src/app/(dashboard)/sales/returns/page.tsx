import { readSaleReturns } from "@/lib/inventory/sales";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { pageOffset, requireInventoryProject } from "../../inventory/_ledger/page-data";
import { Header, LedgerTable, ActionLink } from "../../inventory/_ledger/ui";
import { Pagination } from "../../inventory/_ledger/documents";

export const dynamic = "force-dynamic";

export default async function Page({searchParams}: {searchParams:Promise<{page?:string}>}) {
  await requireInventoryProject();
  const offset=pageOffset((await searchParams).page);
  const rows=await readSaleReturns(offset);
  return <main className="space-y-5">
    <Header title="Sales Returns" description="Review refunded sales and stock returned to inventory."/>
    <LedgerTable title="Refund history" columns={["Invoice","Customer","Date","Reason","Refunded","Method","Restocked","Details"]}
      rows={rows.slice(0,50).map(row=>[
        row.invoice_number,row.customer||"Walk-in",formatDateTime(row.posted_at),row.reason,formatCurrency(row.refunded_amount,row.currency),
        <span key="method" className="capitalize">{row.method}</span>,row.restocked?"Yes":"No",
        <ActionLink key="view" href={`/sales/all/${row.id}`}>View sale</ActionLink>,
      ])}/>
    <Pagination path="/sales/returns" offset={offset} more={rows.length>50}/>
  </main>;
}
