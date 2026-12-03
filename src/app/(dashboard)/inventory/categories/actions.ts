"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection,isDevelopment } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";

const categorySchema=z.object({
  id:z.uuid().optional(),operation:z.enum(["create","update","delete"]),
  name:z.string().trim().max(120).default(""),description:z.string().trim().max(500).default(""),
  image:z.string().max(360000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/).nullable().default(null),
}).refine(value=>value.operation==="create"||!!value.id);

export async function mutateCategory(raw:unknown) {
  const parsed=categorySchema.safeParse(raw);
  if(!parsed.success)return "Check the category details and image size.";
  if(!isDevelopment()||routeFeatureState("/inventory/categories",(await readFeatureSettings()).policies)!=="available")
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
