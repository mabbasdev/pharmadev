import { businessZone } from "@/lib/business-period";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/access";
import { deliveryAccess } from "@/lib/inventory/delivery-directory";
import { readSupplierDirectory,readSupplierItems,readSupplierProfile,supplierShareUrl } from "@/lib/inventory/suppliers";
import { reportDownload } from "@/lib/reporting/download";
import { formatDateTime } from "@/lib/utils";

export async function GET(request:Request){
  await requireStaff();
  if(!await deliveryAccess("/purchases/suppliers"))return new Response(null,{status:404});
  const params=new URL(request.url).searchParams,format=params.get("format"),id=params.get("id"),q=params.get("q")?.slice(0,160).trim()??"";
  if(format!=="pdf"&&format!=="xlsx")return new Response("Choose PDF or Excel.",{status:400});
  if(!id){
    const rows=await readSupplierDirectory(q,5001);
    if(rows.length>5000)return new Response("Filter to 5,000 suppliers or fewer.",{status:422});
    return reportDownload(format,"supplier-directory","Suppliers","PharmaDev · Supplier directory",{
      columns:["Supplier","Contact","Email","Phone","Drug license","License expiry","Linked medicines","Receipts"],
      rows:rows.map(r=>[r.name,r.contact_name,r.email,r.phone,r.drug_license,r.license_expires_on,r.linked,r.purchases]),
    });
  }
  if(!z.uuid().safeParse(id).success)return new Response(null,{status:404});
  const supplier=await readSupplierProfile(id);
  if(!supplier)return new Response(null,{status:404});
  const url=supplierShareUrl(supplier.share_token,supplier.share_expires_at)??undefined;
  const caption=supplier.name+(url&&supplier.share_expires_at?` · Link expires ${formatDateTime(supplier.share_expires_at,businessZone)}`:"");
  const profile=params.get("section")==="profile";
  const rows=profile?[]:await readSupplierItems(id,q,5001);
  if(rows.length>5000)return new Response("Filter to 5,000 lot records or fewer.",{status:422});
  return reportDownload(format,profile?"supplier-profile":"supplier-supply-history",profile?"Supplier profile":"Supplier supply history",caption,profile?{
    columns:["Field","Value"],
    rows:[["Supplier",supplier.name],["Contact",supplier.contact_name],["Email",supplier.email],["Phone",supplier.phone],["Address",supplier.address],
      ["Drug license",supplier.drug_license],["License expiry",supplier.license_expires_on],["Tax registration",supplier.tax_number]],
  }:{
    columns:["Receipt","Posted (PKT)","Medicine","SKU","Lot","Expiry","Originally received"],
    rows:rows.map(r=>[r.reference,formatDateTime(r.posted_at,businessZone),r.name,r.sku,r.lot,r.expiry,r.units]),
  },[],false,"a4",url);
}
