import { PeriodFilter } from "@/components/ui/period-filter";
import { readRange,rangeQuery } from "@/lib/business-period";
import { AccountActivity } from "../customers/transactions/account-activity";
import { readOperationRows,reportNames,pageSize,type ReportKind } from "@/lib/reporting/data";
import { operationTable } from "@/lib/reporting/format";
import { Header,LedgerTable,panelStyle } from "../inventory/_ledger/ui";
import { requireInventoryProject } from "../inventory/_ledger/page-data";

export type { ReportSearch } from "./report-controls";
import { ExportButtons,ReportPagination,reportPageNumber,type ReportSearch } from "./report-controls";
const descriptions={sales:"Posted sales, credits and reversals by date. Revenue excludes sales tax.",purchases:"Posted purchase receipts and their recorded acquisition cost.",
  inventory:"Stock movements by ledger date, warehouse and lot.",customers:"Invoices, receipts, credits and outstanding balances."};
export async function ReportView({kind,search}:{kind:ReportKind;search:ReportSearch}){
  await requireInventoryProject();
  if(kind==="customers")return <AccountActivity path="/reports/customers" search={search}/>;
  const range=readRange(search),page=reportPageNumber(search.page),path=`/reports/${kind}`,query=rangeQuery(range).toString();
  const rows=await readOperationRows(kind,range,(page-1)*pageSize,pageSize+1);
  const table=operationTable(kind,rows.slice(0,pageSize),true);
  return <main className="space-y-5">
    <Header title={reportNames[kind]} description={descriptions[kind]} actions={<ExportButtons path={path+"/download"} query={query}/>}/>
    <section className={panelStyle}><PeriodFilter key={query} path={path} range={range}/></section>
    <LedgerTable title={reportNames[kind]} columns={table.columns} rows={table.rows.map(row=>row.map(value=>value??"—"))}/>
    <ReportPagination path={path} query={query} page={page} more={rows.length>pageSize}/>
  </main>;
}
