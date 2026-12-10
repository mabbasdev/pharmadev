"use server";
import { requireStaff } from "@/lib/auth/access";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";

const categorySchema=z.object({
  id:z.uuid().optional(),operation:z.enum(["create","update","delete"]),
  name:z.string().trim().max(120).default(""),description:z.string().trim().max(500).default(""),
  image:z.string().max(360000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/).nullable().default(null),
}).refine(value=>value.operation==="create"||!!value.id);

export async function mutateCategory(raw:unknown) {
  await requireStaff();
  const parsed=categorySchema.safeParse(raw);
  if(!parsed.success)return "Check the category details and image size.";
  if(!workspaceConfigured()||routeFeatureState("/inventory/categories",(await readFeatureSettings()).policies)!=="available")
    return "Categories are unavailable.";
  const {sql,distributor}=developmentConnection();
  const {operation,id,name,description,image}=parsed.data;
  try {
    await sql`SELECT save_medicine_category(${distributor},${id??randomUUID()},${operation},${name},${description},${image})`;
    for(const path of ["/inventory","/sales","/reports","/dashboard"])revalidatePath(path,"layout");
    return null;
  }catch(error){
    if(error&&typeof error==="object"&&"code" in error&&"message" in error&&error.code==="P0001")return String(error.message);
    return "Category could not be saved. If it is linked to medicines, reassign them first.";
  }
}

export async function moveCategoryMedicines(raw:unknown) {
  await requireStaff();
  const data=z.object({source:z.uuid(),destination:z.uuid(),medicineIds:z.array(z.uuid()).min(1)}).safeParse(raw);
  if(!data.success)return {error:"Choose a destination category."};
  if(!workspaceConfigured()||routeFeatureState("/inventory/categories",(await readFeatureSettings()).policies)!=="available")
    return {error:"Categories are unavailable."};
  const {sql,distributor}=developmentConnection();
  const {source,destination,medicineIds}=data.data;
  try{
    const [row]=await sql`SELECT reassign_category_medicines(${distributor},${source},${destination},
      ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(medicineIds)}::jsonb)::uuid)) AS moved`;
    for(const path of ["/inventory","/sales","/purchases","/reports","/dashboard"])revalidatePath(path,"layout");
    return {moved:Number(row.moved)};
  }catch(error){
    if(error&&typeof error==="object"&&"code" in error&&"message" in error&&error.code==="P0001")return {error:String(error.message)};
    return {error:"Could not move the medicines. Reload the category before retrying."};
  }
}
