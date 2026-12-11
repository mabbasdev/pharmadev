import { requireStaff } from "@/lib/auth/access";
import { z } from "zod";
import { developmentConnection } from "@/lib/db/development";
import { deliveryAccess,riderImageSlots } from "@/lib/inventory/delivery-directory";

export async function GET(_request:Request,{params}:{params:Promise<{id:string;slot:string}>}){
  await requireStaff();
  const {id,slot}=await params;
  if(!z.uuid().safeParse(id).success||!riderImageSlots.some(value=>value===slot)||!await deliveryAccess("/delivery/riders"))
    return new Response(null,{status:404});
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT i.mime,encode(i.image_data,'base64') AS image
    FROM delivery_rider_images i JOIN distributors d ON d.id=i.distributor_id
    WHERE d.code=${distributor} AND i.rider_id=${id} AND i.slot=${slot}`;
  if(!row)return new Response(null,{status:404});
  return new Response(Uint8Array.from(Buffer.from(row.image,"base64")).buffer,{headers:{
    "Content-Type":row.mime,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin",
  }});
}
