import { readFinanceReport } from "@/lib/reporting/finance-data";
import { readRange,rangeQuery } from "@/lib/business-period";
import { PeriodFilter } from "@/components/ui/period-filter";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import { Header,LedgerTable,panelStyle } from "../inventory/_ledger/ui";
import { ExportButtons,ReportStats,type ReportSearch } from "./report-controls";

export async function FinanceReport({kind,search}:{kind:"tax"|"profit-loss";search:ReportSearch}){
  await requireInventoryProject();
  const range=readRange(search,"custom"),path=`/reports/${kind}`,query=rangeQuery(range).toString();
  const {table,summary}=await readFinanceReport(kind,range,true);
  const title=kind==="tax"?"Tax Report":"Profit & Loss Report";
  return <main className="space-y-5">
    <Header title={title} description={kind==="tax"?"Sales tax after credits and refunds. Purchase receipts currently record acquisition cost only.":"Gross profit by posting month. Profit is unavailable for months with unknown inventory costs."}
      actions={<ExportButtons path={path+"/download"} query={query}/>}/>
    <ReportStats values={summary}/>
    <section className={panelStyle}><PeriodFilter key={query} range={range} path={path}/></section>
    <LedgerTable title={title} columns={table.columns} rows={table.rows.map(row=>row.map(value=>value??"—"))}/>
  </main>;
}
