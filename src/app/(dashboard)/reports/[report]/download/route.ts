import { z } from "zod";
import { isDevelopment } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { readRange } from "@/lib/business-period";
import { readAccount,readCustomerProfile,readOperationRows,reportNames,type ReportKind } from "@/lib/reporting/data";
import { accountSummary,accountTable,operationTable } from "@/lib/reporting/format";
import { reportDownload } from "@/lib/reporting/download";

export async function GET(request:Request,{params}:{params:Promise<{report:string}>}) {
  const {report}=await params;
  if(!isDevelopment()||!Object.hasOwn(reportNames,report))return new Response(null,{status:404});
  const kind=report as ReportKind;
  const search=new URL(request.url).searchParams;
  const profile=search.get("customer");
  const policies=(await readFeatureSettings()).policies;
  const canExport=routeFeatureState(`/reports/${kind}`,policies)==="available"||
    (kind==="customers"&&(routeFeatureState("/customers/transactions",policies)==="available"||
      (profile&&routeFeatureState("/customers/all",policies)==="available")));
  if(!canExport)return new Response(null,{status:404});
  const format=search.get("format");
  if(format!=="pdf"&&format!=="xlsx")return new Response("Select PDF or XLSX.",{status:400});
  if(profile&&(!z.uuid().safeParse(profile).success||kind!=="customers"))return new Response(null,{status:404});
  const range=readRange(Object.fromEntries(search),profile?"all":"month");
  const title=reportNames[kind];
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
  const rows=await readOperationRows(kind,range,0,max+1);
  if(rows.length>max)return new Response("Select a shorter period for download.",{status:422});
  return reportDownload(format,`pharmadev-${kind}-${range.from}`,title,note,operationTable(kind,rows,format==="pdf"));
}
