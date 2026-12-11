import { sellerProfilePdf } from "@/lib/sellers/seller-profile-pdf";
import { requireStaff } from "@/lib/auth/access";
import { readSellers,sellerIdPattern,sellerSaleLines } from "@/lib/sellers/data";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { reportDownload } from "@/lib/reporting/download";
import { readReviewRows,reviewColumns } from "@/lib/reporting/qa-returns";
import { readRange } from "@/lib/business-period";
import { formatDate,formatDateTime } from "@/lib/utils";

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
  await requireStaff();
  const {id}=await params;
  if(!sellerIdPattern.test(id))return new Response(null,{status:404});
  const [seller]=await readSellers(id);
  if(!seller)return new Response(null,{status:404});
  const query=new URL(request.url).searchParams,format=query.get("format"),section=query.get("section");
  if(format!=="pdf"&&format!=="xlsx")return new Response("Choose PDF or Excel.",{status:400});
  if(section==="profile"&&format==="pdf")return sellerProfilePdf(seller);
  if(section==="profile")return reportDownload(format,"seller-profile",seller.name,"PharmaDev seller profile",{
    columns:["Field","Value"],rows:[["Name",seller.name],["Email",seller.email],["Phone",seller.phone],
      ["Joined",formatDate(seller.joined_at)],["Status",seller.archived_at?"Archived":seller.revoked?"Inactive":"Active"]],
  });
  if(section!=="sales"&&section!=="returns"&&section!=="lines")return new Response(null,{status:404});
  const path=section==="returns"?"/sales/returns":"/sales/all";
  if(routeFeatureState(path,(await readFeatureSettings()).policies)!=="available")return new Response(null,{status:404});
  const range=readRange(Object.fromEntries(query),"all");
  if(section==="lines"){
    const rows=await sellerSaleLines(id,range);
    if(rows.length>5000)return new Response("Filter the export by date to 5,000 line items or fewer.",{status:422});
    return reportDownload(format,"seller-line-items","Seller sales line items",`${seller.name} · ${range.from} to ${range.to}`,{
      columns:["Invoice","Date","Customer","Seller","Medicine","Lot","Expiry","Quantity","Currency","Unit price","Line net","Status"],
      rows:rows.map(r=>[r.invoice_number,formatDateTime(r.posted_at),r.customer,r.seller,r.medicine,r.lot,r.expiry,Number(r.quantity),
        r.currency,Number(r.unit_price),Number(r.amount),r.status]),
    },[],false,"a3");
  }
  const kind=section==="sales"?"sales":"sales-returns";
  const rows=await readReviewRows(kind,{seller:id,history:true,range,limit:5001});
  if(rows.length>5000)return new Response("History exceeds 5,000 rows. Use the filtered Sales or Returns export.",{status:422});
  return reportDownload(format,`seller-${section}`,section==="sales"?"Seller sales history":"Seller returns history",`${seller.name} · ${range.from} to ${range.to}`,
    {columns:reviewColumns(kind),rows:rows.map(row=>row.cells)},[],false,"a3");
}
