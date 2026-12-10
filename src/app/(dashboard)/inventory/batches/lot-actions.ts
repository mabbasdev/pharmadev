"use server";
import { requireStaff } from "@/lib/auth/access";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";

const version=z.string().min(1).max(80);
const target=z.object({id:z.uuid(),version,stockVersion:z.string().regex(/^[a-f0-9]{32}$/)});
const fields=z.object({targets:z.array(target).min(1).max(100)});
const change=z.discriminatedUnion("operation",[
  fields.extend({operation:z.literal("expiry"),expiresOn:z.iso.date(),expiresTime:z.iso.time({precision:-1}).nullable()}),
  fields.extend({operation:z.literal("warehouse"),warehouseId:z.uuid()}),
  fields.extend({operation:z.literal("merge"),lotId:z.uuid(),lotVersion:version,expiryChoice:z.literal("destination").nullable()}),
]);

export async function changeLots(raw:unknown) {
  await requireStaff();
  const data=change.safeParse(raw);
  if(!data.success)return {error:"Choose the lots and check the destination or expiry."};
  if(!workspaceConfigured())return {error:"Lot Management is unavailable."};
  try{
    const {policies}=await readFeatureSettings();
    const modulePath=data.data.operation==="warehouse"?"/inventory/transfers":"/inventory/expiry";
    if(["/inventory/batches",modulePath].some(path=>routeFeatureState(path,policies)!=="available"))
      return {error:"Contact your administrator for access to this operation."};
    const {sql,distributor}=developmentConnection();
    const {operation,targets,...payload}=data.data;
    await sql`SELECT apply_lot_changes(${distributor},${operation},${JSON.stringify(targets)}::jsonb,${JSON.stringify(payload)}::jsonb)`;
    for(const path of ["/inventory","/sales","/purchases","/reports","/dashboard"])revalidatePath(path,"layout");
    return {};
  }catch(error){
    if(error&&typeof error==="object"&&"code" in error&&"message" in error&&error.code==="P0001")return {error:String(error.message)};
    return {error:"Could not confirm the lot change. Check migration 021 and reload the stock before retrying."};
  }
}
