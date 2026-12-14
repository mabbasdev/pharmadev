"use server";
import { requireStaff } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";

const rate=z.coerce.number().min(0).max(100);
const revision=z.object({id:z.uuid(),replacement:z.uuid(),credit:z.uuid(),balance:z.string().regex(/^\d+(\.\d{1,4})?$/),
  reason:z.string().trim().min(3).max(500),taxRate:rate,discount:rate,
  items:z.array(z.object({medicineId:z.uuid(),quantity:z.coerce.number().int().min(1).max(1000000),discount:rate,taxRate:rate.optional()})).min(1).max(250)})
  .refine(data=>new Set(data.items.map(item=>item.medicineId)).size===data.items.length);
async function allowed(path:string){
  return workspaceConfigured()&&routeFeatureState(path,(await readFeatureSettings()).policies)==="available";
}
function refreshSale() {
  for(const path of ["/sales","/inventory","/reports","/customers","/dashboard"])revalidatePath(path,"layout");
}
export async function reviseSale(raw:unknown) {
  const {id:operator,name:issuer} = await requireStaff();
  const parsed=revision.safeParse(raw);
  if(!parsed.success)return {error:"Check the reason, rates and quantities. Each medicine can appear once."};
  if(!await allowed("/sales/all"))return {error:"Contact your administrator for access."};
  const {id,replacement,credit,balance,reason,...quote}=parsed.data;
  const {sql,distributor}=developmentConnection();
  try{
    await sql.transaction([
      sql`SELECT set_config('pharmadev.invoice_issuer',${issuer},true),
        set_config('pharmadev.document_operator',${operator},true),set_config('pharmadev.replacement_id',${replacement},true),
        set_config('pharmadev.replacement_operator',coalesce(i.operator_user_id,''),true),
        set_config('pharmadev.replacement_operator_name',coalesce(i.operator_name,n.sales_snapshot->>'issuer',''),true)
        FROM inventory_documents i JOIN distributors d ON d.id=i.distributor_id
        JOIN sale_invoice_numbers n ON n.sale_id=i.id WHERE d.code=${distributor} AND i.id=${id}`,
      sql`SELECT revise_open_sale(${distributor},${id},${replacement},${credit},${reason},${balance}::numeric,${JSON.stringify(quote)}::jsonb)`,
    ]);
    refreshSale();
    return {id:replacement};
  }catch(error){
    const detail=error instanceof Error?error.message:"";
    const message=["Only current unpaid sales","replacement total cannot","Insufficient","Not enough","warehouse is","Customer is","workspace currency","warranty price"].find(part=>detail.toLowerCase().includes(part.toLowerCase()));
    return {error:message?detail:"Could not revise this sale. Check its status, customer and warehouse stock."};
  }
}
export async function setShipmentStatus(id:string,status:unknown) {
  await requireStaff();
  const state=z.enum(["collection","pending","picked_up","delivered"]).safeParse(status);
  if(!state.success||!z.uuid().safeParse(id).success||!await allowed("/sales/all"))return "Shipment editing is unavailable.";
  const {sql,distributor}=developmentConnection();
  try{
    await sql`SELECT update_sale_fulfillment(${distributor},${id},${state.data})`;
    refreshSale();return null;
  }catch{return "That shipment transition is unavailable. Dispatch the parcel before marking it picked up or delivered.";}
}
