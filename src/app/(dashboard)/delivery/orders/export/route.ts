import { requireWorkspace } from "@/lib/auth/access";
import { z } from "zod";
import { deliveryAccess, readDeliveries } from "@/lib/inventory/delivery-directory";
import { deliveryCell,deliveryColumns,deliveryStatuses,selectedDeliveryColumns } from "@/lib/inventory/delivery-table";
import { reportDownload } from "@/lib/reporting/download";

export async function GET(request:Request){
  const {seller}=await requireWorkspace();
  const params=new URL(request.url).searchParams;
  const riderId=params.get("rider")??undefined;
  if(seller&&riderId)return new Response(null,{status:404});
  if(!await deliveryAccess(riderId?"/delivery/riders":"/delivery/orders"))return new Response(null,{status:404});
  if(riderId&&!z.uuid().safeParse(riderId).success)return new Response(null,{status:404});
  const format=params.get("format");
  if(format!=="pdf"&&format!=="xlsx")return new Response("Choose PDF or Excel.",{status:400});
  const status=riderId?"delivered":deliveryStatuses.find(value=>value===params.get("status"))??"";
  const rows=await readDeliveries({riderId,status,query:params.get("q")?.slice(0,160).trim()});
  if(rows.length>5000)return new Response("Filter the table to 5,000 deliveries or fewer.",{status:422});
  const columns=selectedDeliveryColumns(params.get("columns"));
  return reportDownload(format,"pharmadev-deliveries",riderId?"Delivered orders":"Deliveries","Pakistan time",{
    columns:["Invoice",...columns.map(key=>deliveryColumns[key])],
    rows:rows.map(row=>[row.reference,...columns.map(key=>deliveryCell(row,key))]), emptyMessage:"No deliveries match these filters.",
  },[],false,columns.length>7?"a3":"a4");
}
