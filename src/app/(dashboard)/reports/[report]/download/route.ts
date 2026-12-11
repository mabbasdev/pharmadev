import { requireWorkspace } from "@/lib/auth/access";
import { cookies } from "next/headers";
import { z } from "zod";
import { workspaceConfigured } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { readRange } from "@/lib/business-period";
import { readAccount,readCustomerProfile,readOperationRows,readOperationTotals,readSalesReport,reportNames,type ReportKind } from "@/lib/reporting/data";
import { accountSummary,accountTable,operationTable } from "@/lib/reporting/format";
import { readFinanceReport } from "@/lib/reporting/finance-data";
import { lifecycleEvent,readCustomerAudit } from "@/lib/reporting/customer-audit";
import { readExpiryReport } from "@/lib/reporting/stock-expiry";
import { expiryLevels } from "@/lib/inventory/expiry";
import { readColumnSelection,exportColumnSelection } from "@/lib/reporting/sales-columns";
import { salesFilters,salesTable,summarizeSales } from "@/lib/reporting/sales-format";
import { reportDownload } from "@/lib/reporting/download";

function reportOrigin(request:Request) {
  const current=new URL(request.url);
  const host=request.headers.get("host");
  if(host&&/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::[0-9]{1,5})?$/i.test(host)){
    try{current.host=host;}catch{/* Keep the request URL. */}
  }
  if(process.env.APP_PUBLIC_URL){
    try{
      const configured=new URL(process.env.APP_PUBLIC_URL);
      if(configured.protocol==="https:"||configured.protocol==="http:")return configured.origin;
    }catch{/* Use the request origin. */}
  }
  return current.origin;
}

export async function GET(request:Request,{params}:{params:Promise<{report:string}>}) {
  const {report}=await params;
  const {seller}=await requireWorkspace();
  if(seller&&report!=="sales")return new Response(null,{status:404});
  if(!workspaceConfigured()||(!Object.hasOwn(reportNames,report)&&report!=="expiry"&&report!=="customer-audit"&&report!=="tax"&&report!=="profit-loss"))return new Response(null,{status:404});
  const kind=report as ReportKind|"expiry"|"customer-audit"|"tax"|"profit-loss";
  const search=new URL(request.url).searchParams;
  const profile=search.get("customer");
  const policies=(await readFeatureSettings()).policies;
  const canExport=(kind==="customer-audit"?routeFeatureState("/customers/all/history",policies)==="available":routeFeatureState(`/reports/${kind}`,policies)==="available")||
    (kind==="customers"&&(routeFeatureState("/customers/transactions",policies)==="available"||
      (profile&&routeFeatureState("/customers/all",policies)==="available")));
  if(!canExport)return new Response(null,{status:404});
  const format=search.get("format");
  if(format!=="pdf"&&format!=="xlsx")return new Response("Select PDF or XLSX.",{status:400});
  if(profile&&(!z.uuid().safeParse(profile).success||kind!=="customers"))return new Response(null,{status:404});
  const range=readRange(Object.fromEntries(search),profile?"all":"custom");
  const title=kind==="expiry"?"Expiry Report":kind==="customer-audit"?"Customer Lifecycle Audit":kind==="tax"?"Tax Report":kind==="profit-loss"?"Profit & Loss Report":reportNames[kind];
  const note=`${range.from} to ${range.to} (Pakistan time)`;
  const max=5000;
  if(kind==="customers"){
    const entry=search.get("entry");
    const {rows,totals}=await readAccount(range,{customer:profile,entry,order:"asc",limit:max+1});
    if(rows.length>max)return new Response("Select a shorter period for download.",{status:422});
    const customer=profile?await readCustomerProfile(profile):null;
    if((profile&&!customer)||(entry&&!rows.length))return new Response(null,{status:404});
    const caption=`${customer?.name??"All customers"} | ${note}${entry?` | ${rows[0].reference}`:""}`;
    return reportDownload(format,entry?`transaction-${rows[0].reference.replace(/[^\w-]/g,"-")}`:profile?"customer-statement":"customer-report",
      entry?"Customer Transaction":profile?"Customer Statement":title,caption,accountTable(rows,format==="pdf"),entry?[]:accountSummary(totals));
  }
  if(kind==="expiry"){
    const status=search.get("status")??"all";
    const {table,summary}=await readExpiryReport(range,Object.hasOwn(expiryLevels,status)?status:"all");
    if(table.rows.length>max)return new Response("Select a shorter period for download.",{status:422});
    return reportDownload(format,`pharmadev-expiry-${range.from}`,title,note,table,summary,true);
  }
  if(kind==="sales"){
    const {rows,totals}=await readSalesReport(range,salesFilters(Object.fromEntries(search)),0,max+1);
    if(rows.length>max)return new Response("Select a shorter period for download.",{status:422});
    const columns=exportColumnSelection(readColumnSelection(search.get("columns")??(await cookies()).get("pharmadev-sales-report-columns")?.value));
    const origin=reportOrigin(request);
    return reportDownload(format,`pharmadev-sales-${range.from}`,title,note,salesTable(rows,columns,format==="pdf",origin),summarizeSales(totals),true);
  }
  if(kind==="customer-audit"){
    const {table}=await readCustomerAudit(range,lifecycleEvent(search.get("event")),search.get("q")?.trim().slice(0,100)??"",0,max+1);
    if(table.rows.length>max)return new Response("Select a shorter period for download.",{status:422});
    return reportDownload(format,`pharmadev-customer-audit-${range.from}`,title,note,table);
  }
  if(kind==="tax"||kind==="profit-loss"){
    const {table,summary}=await readFinanceReport(kind,range,format==="pdf");
    return reportDownload(format,`pharmadev-${kind}-${range.from}`,title,note,table,summary,true);
  }
  const [rows,summary]=await Promise.all([readOperationRows(kind,range,0,max+1),readOperationTotals(kind,range)]);
  if(rows.length>max)return new Response("Select a shorter period for download.",{status:422});
  return reportDownload(format,`pharmadev-${kind}-${range.from}`,title,note,operationTable(kind,rows,format==="pdf"),summary,true);
}
