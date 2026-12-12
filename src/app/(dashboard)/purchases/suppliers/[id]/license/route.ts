import { z } from "zod";
import { requireStaff } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { deliveryAccess } from "@/lib/inventory/delivery-directory";
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){
  await requireStaff();const {id}=await params;
  if(!z.uuid().safeParse(id).success||!await deliveryAccess("/purchases/suppliers"))return new Response(null,{status:404});
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT encode(s.license_pdf,'base64') AS pdf
    FROM suppliers s JOIN distributors d ON d.id=s.distributor_id WHERE s.id=${id} AND d.code=${distributor}`;
  if(!row?.pdf)return new Response(null,{status:404});
  return new Response(Uint8Array.from(Buffer.from(row.pdf,"base64")),{headers:{
    "Content-Type":"application/pdf","Content-Disposition":'attachment; filename="supplier-license.pdf"',
    "X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store",
  }});
}
