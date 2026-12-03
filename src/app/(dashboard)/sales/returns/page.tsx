import { z } from "zod";
import { readItemRefunds,readSaleReturns } from "@/lib/inventory/sales";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { pageOffset, requireInventoryProject } from "../../inventory/_ledger/page-data";
import { Header, LedgerTable, ActionLink } from "../../inventory/_ledger/ui";

export const dynamic = "force-dynamic";

export default async function Page({searchParams}: {searchParams:Promise<{page?:string;sale?:string}>}) {
  await requireInventoryProject();
  const search=await searchParams;
  const offset=pageOffset(search.page);
  const saleId=z.uuid().safeParse(search.sale).data;
  const [rows,credits]=await Promise.all([saleId?[]:readSaleReturns(offset),readItemRefunds({offset,saleId})]);
  const pageHref=(page:number)=>`/sales/returns?page=${page}${saleId?`&sale=${saleId}`:""}`;
  return <main className="space-y-5">
    <Header title="Sales Returns" description="Review refunded sales and stock returned to inventory."/>
    <LedgerTable title="Item refund invoices" columns={["Credit note","Customer","Date","Units","Payout","Details"]}
      rows={credits.slice(0,50).map(credit=>[credit.reference,credit.customer||"Walk-in",formatDateTime(credit.posted_at),credit.units,
        formatCurrency(credit.payout,credit.currency),<ActionLink key="credit" href={`/sales/returns/${credit.id}`}>View credit note</ActionLink>])}/>
    {rows.length>0&&<LedgerTable title="Whole-sale refunds" columns={["Invoice","Customer","Date","Reason","Refunded","Method","Restocked","Details"]}
      rows={rows.slice(0,50).map(row=>[
        row.invoice_number,row.customer||"Walk-in",formatDateTime(row.posted_at),row.reason,formatCurrency(row.refunded_amount,row.currency),
        <span key="method" className="capitalize">{row.method}</span>,row.restocked?"Yes":"No",
        <ActionLink key="view" href={`/sales/all/${row.id}`}>View sale</ActionLink>,
      ])}/>}
    <nav aria-label="Refund pages" className="flex gap-2">
      {offset>0&&<ActionLink href={pageHref(offset/50)}>Previous</ActionLink>}
      {(rows.length>50||credits.length>50)&&<ActionLink href={pageHref(offset/50+2)}>Next</ActionLink>}
    </nav>
  </main>;
}
