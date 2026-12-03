import Link from "@/components/ui/feature-link";
import { PeriodFilter } from "@/components/ui/period-filter";
import { SearchInput } from "@/components/ui/search-input";
import { lifecycleEvent,lifecycleEvents,readCustomerAudit } from "@/lib/reporting/customer-audit";
import { readRange,rangeQuery } from "@/lib/business-period";
import { requireInventoryProject } from "../../../../inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "../../../../inventory/_ledger/ui";
import { CatalogSelect } from "../../../../inventory/medicines/catalog-fields";
import { ExportButtons,ReportPagination,reportPageNumber,type ReportSearch } from "../../../../reports/report-controls";

const path="/customers/all/history/lifecycle";
export default async function Page({searchParams}:{searchParams:Promise<ReportSearch>}){
  await requireInventoryProject();
  const search=await searchParams,range=readRange(search,"custom"),page=reportPageNumber(search.page);
  const event=lifecycleEvent(search.event),q=search.q?.trim().slice(0,100)??"";
  const {rows,table}=await readCustomerAudit(range,event,q,(page-1)*30,31);
  const params=rangeQuery(range);params.set("event",event);params.set("q",q);
  const query=params.toString();
  return <main className="space-y-5">
    <Header title="Customer Lifecycle Audit" description="Archived, restored and deleted customer records. Open a profile to review retained transactions."
      actions={<><ActionLink href="/customers/all/history">Profile changes</ActionLink><ExportButtons path="/reports/customer-audit/download" query={query}/></>}/>
    <section className={panelStyle}><PeriodFilter key={query} range={range} path={path}>
      <SearchInput name="q" aria-label="Search customer or phone" placeholder="Search customer or phone" defaultValue={q} className="min-w-44 flex-1"/>
      <div className="min-w-40"><CatalogSelect name="event" label="Lifecycle event" defaultValue={event} items={[{value:"all",label:"All events"},...lifecycleEvents.map(value=>({value,label:value}))]}/></div>
    </PeriodFilter></section>
    <LedgerTable title="Customer lifecycle" columns={table.columns} rows={table.rows.slice(0,30).map((row,index)=>[
      row[0],<Link key="customer" className="font-medium text-primary underline underline-offset-4" href={`/customers/all/${rows[index].customer_id}`}>{row[1]}</Link>,...row.slice(2),
    ])}/>
    <ReportPagination path={path} query={query} page={page} more={rows.length>30}/>
  </main>;
}
