import { requireWorkspace } from "@/lib/auth/access";
import { readSellers } from "@/lib/sellers/data";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import Link from "@/components/ui/feature-link";
import { PeriodFilter } from "@/components/ui/period-filter";
import { readRange,rangeQuery } from "@/lib/business-period";
import { AccountActivity } from "../customers/transactions/account-activity";
import { readOperationRows,readOperationTotals,readReportWarehouses,readSalesReport,reportNames,pageSize,type ReportKind } from "@/lib/reporting/data";
import { operationTable } from "@/lib/reporting/format";
import { readColumnSelection } from "@/lib/reporting/sales-columns";
import { salesFilters,salesTable,summarizeSales } from "@/lib/reporting/sales-format";
import { Header,LedgerTable,panelStyle } from "../inventory/_ledger/ui";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import { SalesColumns,SalesFilters } from "./report-filters";
import { ExportButtons,ReportPagination,ReportStats,reportPageNumber,type ReportSearch } from "./report-controls";

export type { ReportSearch } from "./report-controls";

export async function ReportView({kind,search}:{kind:ReportKind;search:ReportSearch}){
  await requireInventoryProject();
  const {seller}=await requireWorkspace();
  if(seller&&kind!=="sales")notFound();
  if(kind==="customers")return <AccountActivity path="/reports/customers" search={search}/>;
  const range=readRange(search,"custom"),page=reportPageNumber(search.page),path=`/reports/${kind}`,params=rangeQuery(range);
  if(kind==="sales"){
    const filters=salesFilters(search),columns=readColumnSelection(search.columns??(await cookies()).get("pharmadev-sales-report-columns")?.value);
    const [{rows,totals},warehouses,sellers]=await Promise.all([readSalesReport(range,filters,(page-1)*pageSize,pageSize+1),readReportWarehouses(),seller?[]:readSellers()]);
    const table=salesTable(rows.slice(0,pageSize),columns,true);
    for(const [key,value] of Object.entries({q:filters.query,seller:filters.seller,warehouse:filters.warehouse,event:filters.event,shipment:filters.shipment,sort:filters.sort,columns:columns.join(",")}))params.set(key,value);
    const query=params.toString(),summary=summarizeSales(totals);
    return <main className="space-y-5">
      <Header title="Sales Report" description="Invoices, refunds and revisions by posting date. Revenue excludes sales tax." actions={<ExportButtons path={path+"/download"} query={query}/>}/>
      <ReportStats values={summary}/>
      <section className={panelStyle}><PeriodFilter key={query} path={path} range={range} grouped extra={{columns:columns.join(",")}}>
        <SalesFilters filters={filters} warehouses={warehouses} sellers={sellers.map(person=>({id:person.id,name:person.name}))}/><SalesColumns current={columns} query={query}/>
      </PeriodFilter></section>
      <LedgerTable title="Sales report" columns={table.columns} rows={table.rows.map((row,index)=>row.map((value,column)=>
        table.columns[column]==="Reference"?<Link key="reference" className="font-medium text-primary underline underline-offset-4" href={table.links![index]}>{value}</Link>:value??"—"))}/>
      <ReportPagination path={path} query={query} page={page} more={rows.length>pageSize}/>
      <section className={panelStyle}><h2 className="font-semibold">Totals for the filtered report</h2><ReportStats values={summary}/></section>
    </main>;
  }
  const query=params.toString();
  const [rows,summary]=await Promise.all([readOperationRows(kind,range,(page-1)*pageSize,pageSize+1),readOperationTotals(kind,range)]);
  const table=operationTable(kind,rows.slice(0,pageSize),true);
  return <main className="space-y-5">
    <Header title={reportNames[kind]} description={kind==="purchases"?"Supplier receipts, returns and net acquisition costs.":"Stock movements by warehouse and lot."} actions={<ExportButtons path={path+"/download"} query={query}/>}/>
    <ReportStats values={summary}/>
    <section className={panelStyle}><PeriodFilter key={query} path={path} range={range}/></section>
    <LedgerTable title={reportNames[kind]} columns={table.columns} rows={table.rows.map(row=>row.map(value=>value??"—"))}/>
    <ReportPagination path={path} query={query} page={page} more={rows.length>pageSize}/>
  </main>;
}
