"use server";
import { requireStaff,requireWorkspace } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { readOutstandingSales } from "@/lib/inventory/shop";
import { z } from "zod";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { featureState, routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";

const id=z.uuid();
const label=z.string().trim().min(1).max(160);
const reference=z.string().trim().min(1).max(100);
const shipment=z.object({
  warehouseId:id,destinationId:id,reference,relocate:z.boolean().default(false),
  batchId:id.optional(),batchVersion:z.string().max(80).optional(),
  items:z.array(z.object({medicineId:id,quantity:z.number().int().min(1).max(1000000)})).max(100),
}).refine(i=>i.warehouseId!==i.destinationId && (i.relocate ? i.items.length===0 : i.items.length>0));

function resultError(error:unknown) {
  if(typeof error==="object"&&error&&"code" in error&&"message" in error){
    if(error.code==="P0001")return String(error.message);
    if(error.code==="23505")return "That name or reference is already in use.";
    if(error.code==="23503")return "The related record is unavailable.";
  }
  return "Could not confirm the save. Check the database and retry.";
}
async function allowed(path:string){
  return workspaceConfigured() && routeFeatureState(path,(await readFeatureSettings()).policies)==="available";
}
function refresh(){
  for(const path of ["/inventory","/sales","/customers","/reports","/dashboard"]) revalidatePath(path,"layout");
}
export async function requestShipment(key:string,raw:unknown){
  await requireStaff();
  const parsed=shipment.safeParse(raw);
  if(!id.safeParse(key).success||!parsed.success)return {error:"Select warehouses and enter valid shipment quantities."};
  try{
    if(!await allowed("/inventory/transfers")||(parsed.data.relocate&&!await allowed("/inventory/warehouses")))return {error:"Shipment access is unavailable."};
    if(parsed.data.batchId&&!await allowed("/inventory/batches"))return {error:"Medicine batch access is unavailable."};
    const {sql,distributor}=developmentConnection();
    await sql`SELECT request_warehouse_shipment(${distributor},${key},${JSON.stringify(parsed.data)}::jsonb)`;
    refresh();return {id:key};
  }catch(e){return {error:resultError(e),uncertain:!(e && typeof e==="object" && "code" in e && /^[0-9A-Z]{5}$/.test(String(e.code)) && !String(e.code).startsWith("08"))};}
}
export async function decideShipment(key:string,approve:boolean){
  await requireStaff();
  if(!id.safeParse(key).success||typeof approve!=="boolean")return {error:"Invalid shipment decision."};
  try{
    if(!await allowed("/inventory/transfers"))return {error:"Shipment access is unavailable."};
    const {sql,distributor}=developmentConnection();
    await sql`SELECT decide_warehouse_shipment(${distributor},${key},${approve})`;
    refresh(); return {id:key};
  }catch(e){return {error:resultError(e)};}
}
export async function deleteWarehouse(key:string,version:string){
  await requireStaff();
  if(!id.safeParse(key).success||!z.string().regex(/^[a-f0-9]{32}$/).safeParse(version).success)return {error:"Invalid warehouse record."};
  try{
    if(!await allowed("/inventory/warehouses"))return {error:"Warehouse access is unavailable."};
    const {sql,distributor}=developmentConnection();
    await sql`SELECT archive_empty_warehouse(${distributor},${key},${version})`;
    refresh(); return {id:key};
  }catch(e){return {error:resultError(e)};}
}

const customer=z.object({id,label,phone:z.string().trim().max(80),kind:z.enum(["individual","pharmacy"]),groupId:id.nullable(),create:z.boolean(),license:z.string().trim().max(100).optional(),
  contactName:z.string().trim().max(160).optional(),contactEmail:z.union([z.literal(""),z.email().max(160)]).optional(),
  licenseExpiry:z.union([z.literal(""),z.iso.date()]).optional(),
  location:z.object({address:z.string().trim().max(350),lat:z.number().min(-90).max(90).nullable(),lng:z.number().min(-180).max(180).nullable()})
    .refine(value=>(value.lat===null)===(value.lng===null)).optional()});
export async function savePOSCustomer(raw:unknown){
  const {seller,user}=await requireWorkspace();
  const {data,success}=customer.safeParse(raw);
  if(!success)return {error:"Enter a name and choose a customer type."};
  if(seller&&!data.create)return {error:"Only the distributor can edit existing customers."};
  try{
    if(!await allowed("/customers/all"))return {error:"Customer access is unavailable."};
    if(data.location&&featureState("customer_delivery_locations",(await readFeatureSettings()).policies)!=="available")
      return {error:"Delivery location access is unavailable."};
    const location=data.location;
    const license=data.kind==="pharmacy"?data.license??"":"";
    const expiry = data.kind === "pharmacy" && license ? data.licenseExpiry || null : null;
    const {sql,distributor}=developmentConnection();
    const [,rows]=await sql.transaction([
      sql`SELECT id FROM distributors WHERE code=${distributor} FOR UPDATE`,
      data.create ? sql`INSERT INTO pos_customers(id,distributor_id,name,phone,kind,group_id,delivery_address,delivery_lat,delivery_lng,license_number,license_expires_on,contact_name,contact_email,created_by)
        SELECT ${data.id},id,${data.label},${data.phone},${data.kind},${data.groupId},${location?.address??""},${location?.lat??null},${location?.lng??null},${license},${expiry}::date,${data.contactName??""},${data.contactEmail??""},${user.id} FROM distributors WHERE code=${distributor}
        ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name WHERE (pos_customers.distributor_id,pos_customers.name,pos_customers.phone,pos_customers.kind,pos_customers.group_id,pos_customers.delivery_address,pos_customers.delivery_lat,pos_customers.delivery_lng,pos_customers.license_number,pos_customers.license_expires_on,pos_customers.contact_name,pos_customers.contact_email)
          IS NOT DISTINCT FROM (EXCLUDED.distributor_id,EXCLUDED.name,EXCLUDED.phone,EXCLUDED.kind,EXCLUDED.group_id,EXCLUDED.delivery_address,EXCLUDED.delivery_lat,EXCLUDED.delivery_lng,EXCLUDED.license_number,EXCLUDED.license_expires_on,EXCLUDED.contact_name,EXCLUDED.contact_email) RETURNING id,customer_code` :
        sql`UPDATE pos_customers c SET name=${data.label},phone=${data.phone},kind=${data.kind},group_id=${data.groupId},license_number=${license},
          license_expires_on=${expiry}::date,contact_name=coalesce(${data.contactName??null},c.contact_name),
          contact_email=coalesce(${data.contactEmail??null},c.contact_email),
          delivery_address=CASE WHEN ${!!location} THEN ${location?.address??""} ELSE c.delivery_address END,
          delivery_lat=CASE WHEN ${!!location} THEN ${location?.lat??null}::numeric ELSE c.delivery_lat END,
          delivery_lng=CASE WHEN ${!!location} THEN ${location?.lng??null}::numeric ELSE c.delivery_lng END
          FROM distributors d WHERE d.id=c.distributor_id AND d.code=${distributor} AND c.id=${data.id} AND c.archived_at IS NULL RETURNING c.id,c.customer_code`,
    ]);
    if(!rows.length)return {error:"The customer is unavailable."};
    refresh();return {id:data.id,customerCode:rows[0].customer_code as string};
  }catch(e){return {error:resultError(e)};}
}
const group=z.object({id,label,discount:z.string().regex(/^\d{1,3}(\.\d{1,3})?$/).refine(n=>Number(n)<=100),create:z.boolean()});
export async function savePOSGroup(raw:unknown){
  await requireStaff();
  const {data,success}=group.safeParse(raw);
  if(!success)return {error:"Enter a group name and a discount between 0 and 100%."};
  try{
    if(!await allowed("/customers/groups"))return {error:"Customer group access is unavailable."};
    const {sql,distributor}=developmentConnection();
    const [,rows]=await sql.transaction([
      sql`SELECT id FROM distributors WHERE code=${distributor} FOR UPDATE`,
      data.create ? sql`INSERT INTO pos_customer_groups(id,distributor_id,name,discount) SELECT ${data.id},id,${data.label},${data.discount} FROM distributors WHERE code=${distributor}
        ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name WHERE (pos_customer_groups.distributor_id,pos_customer_groups.name,pos_customer_groups.discount)
          IS NOT DISTINCT FROM (EXCLUDED.distributor_id,EXCLUDED.name,EXCLUDED.discount) RETURNING id` :
      sql`UPDATE pos_customer_groups g SET name=${data.label},discount=${data.discount} FROM distributors d WHERE d.id=g.distributor_id AND d.code=${distributor} AND g.id=${data.id} RETURNING g.id`,
    ]);
    if(!rows.length)return {error:"The group is unavailable."};
    refresh();return {id:data.id};
  }catch(e){return {error:resultError(e)};}
}
const payment=z.object({id,saleId:id,customerId:id.optional(),amount:z.string().regex(/^\d{1,22}(\.\d{1,4})?$/),method:z.enum(["cash","card","mobile"])});
export async function outstandingSales(customerId: string) {
  await requireWorkspace();
  if (!id.safeParse(customerId).success) return { error: "Select a saved customer." };
  try {
    if (!await allowed("/sales/pos") || !await allowed("/customers/all")) return { error: "Customer balance access is unavailable." };
    return { sales: await readOutstandingSales(customerId) };
  } catch (e) { return { error: resultError(e) }; }
}

export async function addPOSPayment(raw:unknown){
  const {user,seller}=await requireWorkspace();
  const {data,success}=payment.safeParse(raw);
  if(!success)return {error:"Enter a valid payment amount and method."};
  try{
    const permitted = data.customerId
      ? await allowed("/sales/pos") && await allowed("/customers/all")
      : await allowed("/sales/invoices") || await allowed("/sales/all");
    if (!permitted) return { error: "Sales access is unavailable." };
    const {sql,distributor}=developmentConnection();
    await sql.transaction([
      ...(seller?[sql`SELECT pharmadev_assert_seller_sale(${distributor},${user.id},${data.saleId})`]:[]),
      sql`SELECT record_pos_payment(${distributor},${data.id},${data.saleId},${data.amount},${data.method},${data.customerId??null}::uuid)`,
    ]);
    refresh();return {id:data.id};
  }catch(e){return {error:resultError(e)};}
}
