import { readRange,rangeQuery } from "@/lib/business-period";
import { readExpiryReport } from "@/lib/reporting/stock-expiry";
import { expiryLevels } from "@/lib/inventory/expiry";
import { PeriodFilter } from "@/components/ui/period-filter";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { Header,LedgerTable,panelStyle } from "../../inventory/_ledger/ui";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { ExportButtons,ReportPagination,ReportStats,reportPageNumber,type ReportSearch } from "../report-controls";

const path="/reports/expiry";
export default async function Page({searchParams}:{searchParams:Promise<ReportSearch>}) {
  await requireInventoryProject();
  const search=await searchParams,range=readRange(search,"custom"),page=reportPageNumber(search.page);
  const status=search.status&&Object.hasOwn(expiryLevels,search.status)?search.status:"all";
  const params=rangeQuery(range);params.set("status",status);
  const query=params.toString();
  const {visible,table,summary}=await readExpiryReport(range,status);
  const offset=(page-1)*30;
  return <main className="space-y-5">
    <Header title="Expiry Reports" description="Expiry dates for dated lots with stock on hand or in transit." actions={<ExportButtons path={path+"/download"} query={query}/>}/>
    <ReportStats values={summary}/>
    <section className={panelStyle}><PeriodFilter key={query} range={range} path={path}>
      <div className="min-w-44"><CatalogSelect label="Expiry status" name="status" defaultValue={status} items={[{value:"all",label:"All expiry statuses"},...Object.entries(expiryLevels).map(([value,item])=>({value,label:item.label}))]}/></div>
    </PeriodFilter></section>
    <LedgerTable title="Expiry report" columns={table.columns} rows={table.rows.slice(offset,offset+30).map((row,index)=>row.map((cell,column)=>
      column===4?<span key="status" className={`rounded-full px-2 py-1 text-xs font-semibold ${visible[offset+index].expiry.tone}`}>{cell}</span>:cell))}/>
    <ReportPagination path={path} query={query} page={page} more={visible.length>offset+30}/>
  </main>;
}
