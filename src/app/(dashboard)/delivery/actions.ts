"use server";
import { exceedsUploadBudget, uploadBudgetHint } from "@/lib/media/upload-budget";
import { requireStaff,requireWorkspace } from "@/lib/auth/access";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { validPhone } from "@/lib/phone";
import { z } from "zod";
import { developmentConnection } from "@/lib/db/development";
import { deliveryAccess,riderImageSlots,riderTokenHash } from "@/lib/inventory/delivery-directory";
import { validateImage,ImageUploadError } from "@/lib/media/imagekit";

function refresh(){
  revalidatePath("/delivery","layout");
  revalidatePath("/sales","layout");
}

const deliveryChange=z.object({sale:z.uuid(),rider:z.uuid().optional(),status:z.enum(["dispatch","picked_up","delivered"]).optional()});
export async function changeDelivery(raw:unknown){
  const {user,seller}=await requireWorkspace();
  const result=deliveryChange.safeParse(raw);
  if(!result.success||Boolean(result.data.rider)===Boolean(result.data.status))return "Choose one delivery action.";
  try{
    if(!await deliveryAccess("/delivery/orders"))return "Delivery access is unavailable.";
    const {sale,rider,status}=result.data;
    const {sql,distributor}=developmentConnection();
    if(rider&&!await deliveryAccess("/delivery/riders"))return "Delivery personnel access is unavailable.";
    const mutation=rider
      ?sql`SELECT assign_sale_rider(${distributor},${sale},${rider})`
      :sql`SELECT advance_rider_delivery(${distributor},${sale},${status})`;
    if(seller){
      await sql.transaction([sql`SELECT pharmadev_assert_seller_sale(${distributor},${user.id},${sale})`,mutation]);
    }else{
      await mutation;
    }
    refresh();
    return null;
  }catch(error){
    return error&&typeof error==="object"&&"code" in error&&error.code==="P0001"&&"message" in error
      ?String(error.message):"Could not update the delivery.";
  }
}

const short=(limit:number)=>z.string().trim().max(limit);
const riderSchema=z.object({name:short(160).min(1),phone:short(30).refine(validPhone),email:short(160).refine(v=>!v||z.email().safeParse(v).success),
  address:short(350),cnic:short(20).refine(v=>!v||/^\d{5}-?\d{7}-?\d$/.test(v)),license_number:short(100),
  license_expires_on:z.union([z.literal(""),z.iso.date()]),vehicle:short(120),emergency_contact:short(30).refine(value=>!value||validPhone(value)),
  verified:z.boolean(),active:z.boolean(),version:z.string().max(80)});
export async function saveRider(id:string|null,form:FormData){
  await requireStaff();
  if(exceedsUploadBudget(form))return {error:uploadBudgetHint};
  const data=riderSchema.safeParse({...Object.fromEntries(form),verified:form.get("verified")==="on",active:form.get("active")==="on"});
  if(!data.success||(id&&!z.uuid().safeParse(id).success))return {error:"Check the name, CNIC, license, and contact fields. Phone numbers need 7 to 15 digits."};
  try{
    if(!await deliveryAccess("/delivery/riders"))return {error:"Delivery personnel access is unavailable."};
    const images=await Promise.all(riderImageSlots.flatMap(slot=>{
      const file=form.get(slot);
      if(!(file instanceof File)||!file.size)return [];
      return [validateImage(file).then(async()=>({slot,mime:file.type,encoded:Buffer.from(await file.arrayBuffer()).toString("base64")}))];
    }));
    const remove=riderImageSlots.filter(slot=>form.get("remove-"+slot)==="on"&&!images.some(image=>image.slot===slot));
    const {sql,distributor}=developmentConnection();
    const key=id??randomUUID();
    await sql`SELECT write_delivery_rider(${distributor},${key},${!id},${JSON.stringify(data.data)}::jsonb,${JSON.stringify(images)}::jsonb,${remove}::text[])`;
    refresh();
    return {id:key};
  }catch(error){
    if(error instanceof ImageUploadError)return {error:error.message};
    return {error:error&&typeof error==="object"&&"code" in error&&error.code==="P0001"&&"message" in error?String(error.message):"Could not save the rider profile."};
  }
}

export async function setRiderShare(id:string,enable:boolean){
  await requireStaff();
  if(!z.uuid().safeParse(id).success||typeof enable!=="boolean")return {error:"Invalid rider record."};
  try{
    if(!await deliveryAccess("/delivery/riders"))return {error:"Delivery personnel access is unavailable."};
    let origin:URL|undefined;
    if(enable){
      try{origin=new URL(process.env.APP_PUBLIC_URL??"");}
      catch{return {error:"Set APP_PUBLIC_URL before creating a share link."};}
      if(!["http:","https:"].includes(origin.protocol)||origin.username||origin.password)return {error:"Set a valid APP_PUBLIC_URL."};
    }
    const token=enable?randomBytes(32).toString("base64url"):null;
    const {sql,distributor}=developmentConnection();
    const [row]=await sql`UPDATE delivery_riders r SET share_hash=${token?riderTokenHash(token):null},
      share_expires_at=CASE WHEN ${enable} THEN clock_timestamp()+interval '30 days' END
      FROM distributors d WHERE d.id=r.distributor_id AND d.code=${distributor} AND r.id=${id}
      AND (NOT ${enable} OR r.active) RETURNING r.id`;
    if(!row)return {error:"The rider is unavailable."};
    refresh();
    return {url:token&&origin?new URL(`/shared/rider/${token}`,origin).href:null};
  }catch{return {error:"Could not update this link."};}
}
