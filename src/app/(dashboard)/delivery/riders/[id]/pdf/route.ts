import { z } from "zod";
import { requireStaff } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { deliveryAccess,readRiders } from "@/lib/inventory/delivery-directory";
import { personProfilePdf } from "@/lib/sellers/person-pdf";
import { formatDate } from "@/lib/utils";

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  await requireStaff();
  const {id}=await params;
  if(!z.uuid().safeParse(id).success||!await deliveryAccess("/delivery/riders"))return new Response(null,{status:404});
  const {sql,distributor}=developmentConnection();
  const [[rider],[image]]=await Promise.all([readRiders(id),sql`
    SELECT i.mime,encode(i.image_data,'base64') AS image FROM delivery_rider_images i JOIN distributors d ON d.id=i.distributor_id
    WHERE d.code=${distributor} AND i.rider_id=${id} AND i.slot='photo'`]);
  if(!rider)return new Response(null,{status:404});
  return personProfilePdf({
    id,type:"Delivery rider",name:rider.name,status:rider.verified?"Verified by workspace":"Unverified",
    photo:image?`data:${image.mime};base64,${image.image}`:undefined,
    stats:[{label:"Availability",value:rider.active?"Available":"Inactive"},{label:"Delivered orders",value:String(rider.delivered)}],
    detailGroups:[
      {title:"Contact",fields:[{label:"Phone",value:rider.phone},{label:"Email",value:rider.email},{label:"Address",value:rider.address}]},
      {title:"Vehicle and license",fields:[{label:"Vehicle",value:rider.vehicle},{label:"License expires",value:rider.license_expires_on?formatDate(rider.license_expires_on):null}]},
    ],
  });
}
