import { z } from "zod";
import { workspaceConfigured } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { saleColumns, type SaleColumn } from "@/lib/inventory/invoices";
import { reportDownload } from "@/lib/reporting/download";
import { readReviewRows,reviewColumns,type ReviewKind } from "@/lib/reporting/qa-returns";

const paths={sales:"/sales/all","sales-returns":"/sales/returns","purchase-returns":"/purchases/returns"};
const titles={sales:"All Sales","sales-returns":"Sales Returns","purchase-returns":"Purchase Returns"};
export async function reviewDownload(request:Request,kind:ReviewKind){
  if(!workspaceConfigured()||routeFeatureState(paths[kind],(await readFeatureSettings()).policies)!=="available")
    return new Response(null,{status:404});
  const params=new URL(request.url).searchParams,format=params.get("format");
  if(format!=="pdf"&&format!=="xlsx")return new Response("Select PDF or XLSX.",{status:400});
  const q=params.get("q")?.slice(0,160),status=params.get("status")?.slice(0,60);
  const id=z.uuid().safeParse(params.get("id")).data,sale=z.uuid().safeParse(params.get("sale")).data;
  if((params.has("id")&&!id)||(params.has("sale")&&!sale))return new Response(null,{status:404});
  const keys=params.get("columns")?.split(",");
  const labels=kind==="sales"&&keys?keys.flatMap(key=>Object.hasOwn(saleColumns,key)?[saleColumns[key as SaleColumn]]:[]):keys;
  const chosen=reviewColumns(kind).map((label,index)=>({label,index})).filter(item=>item.index===0||labels===undefined||labels.includes(item.label));
  const rows=await readReviewRows(kind,{q,status,id,sale,limit:5001});
  if(rows.length>5000)return new Response("Filter to 5,000 rows or fewer before downloading.",{status:422});
  if(id&&!rows.length)return new Response(null,{status:404});
  return reportDownload(format,kind,titles[kind],"Pakistan time",{
    columns:chosen.map(item=>item.label),rows:rows.map(row=>chosen.map(item=>row.cells[item.index]??null)),
  });
}
