"use server";
import { requireStaff } from "@/lib/auth/access";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";

const id=z.uuid();
const reason=z.string().trim().min(3).max(500);
const quantity=z.coerce.number().int().min(1).max(1000000);
const money=z.string().regex(/^\d{1,18}(\.\d{1,4})?$/);
const settlement=z.object({document:id,amount:money,method:z.enum(["Cash","Bank transfer","Card","Mobile","Other"]),refund:z.boolean()});
const returned=z.object({id,operation:z.enum(["return","revoke"]),reason,lines:z.array(z.object({layerId:id,quantity})).max(150),
  disposition:z.enum(["replace","reduce","close"]).optional(),orderVersion:z.string().min(1).max(80).optional()});
const expiryLine=z.object({layerId:id,quantity});
const expiry=z.object({warehouse:id,lines:z.union([
  expiryLine.extend({targetLotId:id}),
  expiryLine.extend({expiryDate:z.iso.date(),expiryTime:z.iso.time({precision:-1}).nullable(),lot:z.string().trim().max(80),createLot:z.literal(true).optional()}),
]).array().min(1).max(100)});
const order=z.object({id,version:z.string().max(80),edit:z.discriminatedUnion("operation",[
  z.object({operation:z.literal("edit"),reference:z.string().trim().min(1).max(100),supplierId:id,orderedOn:z.iso.date().optional(),
    items:z.array(z.object({medicineId:id,quantity,unitPrice:money})).min(1).max(100)
      .refine(items=>new Set(items.map(item=>item.medicineId)).size===items.length)}),
  z.object({operation:z.enum(["revoke","delete"]),reason}),
])});

async function write(path:string,run:(db:ReturnType<typeof developmentConnection>)=>Promise<unknown>){
  try{
    if(!workspaceConfigured()||routeFeatureState(path,(await readFeatureSettings()).policies)!=="available")return {error:"Contact your administrator for access."};
    await run(developmentConnection());
    for(const section of ["/inventory","/purchases","/reports","/sales","/dashboard"])revalidatePath(section,"layout");
    return {};
  }catch(error){
    const code=typeof error==="object"&&error&&"code" in error?String(error.code):"";
    if(code==="P0001"&&error instanceof Error)return {error:error.message};
    if(code==="23505")return {error:"That reference already exists."};
    return {error:"Could not confirm the change. Check your connection and applied migrations before retrying.",
      uncertain:!code||code.startsWith("08")||code==="40003"};
  }
}

export async function savePurchaseSettlement(request:string,raw:unknown){
  await requireStaff();
  const data=settlement.safeParse(raw);
  if(!data.success||!id.safeParse(request).success)return {error:"Enter a valid amount and payment method."};
  const {document,amount,method,refund}=data.data;
  return write(refund?"/purchases/returns":"/purchases/all",async({sql,distributor})=>{
    await sql`SELECT record_purchase_settlement(${distributor},${request},${document},${amount}::numeric,${method},${refund})`;
  });
}
export async function savePurchaseReturn(request:string,raw:unknown){
  await requireStaff();
  const data=returned.safeParse(raw);
  if(!data.success||!id.safeParse(request).success)return {error:"Choose quantities and enter a reason."};
  const entry=data.data;
  return write(entry.operation==="revoke"?"/purchases/all":"/purchases/returns",async({sql,distributor})=>{
    await sql`SELECT post_purchase_return_with_disposition(${distributor},${request},${entry.id},${entry.operation},${entry.reason},
      ${JSON.stringify(entry.lines)}::jsonb,${entry.disposition??null},${entry.orderVersion??null}::timestamptz)`;
  });
}
export async function restoreOrder(raw:unknown){
  await requireStaff();
  const data=z.object({id,version:z.string().min(1).max(80)}).safeParse(raw);
  if(!data.success)return {error:"Select a valid closed order."};
  return write("/purchases/orders",async({sql,distributor})=>{
    await sql`SELECT restore_purchase_order(${distributor},${data.data.id},${data.data.version}::timestamptz)`;
  });
}

export async function saveOrderChange(raw:unknown){
  await requireStaff();
  const data=order.safeParse(raw);
  if(!data.success)return {error:"Check the required fields and use each medicine once."};
  return write("/purchases/orders",async({sql,distributor})=>{
    const {id,version,edit}=data.data;
    await sql`SELECT change_purchase_order(${distributor},${id},${version}::timestamptz,${edit.operation},${JSON.stringify(edit)}::jsonb)`;
  });
}
export async function saveStockExpiry(request:string,raw:unknown){
  await requireStaff();
  const data=expiry.safeParse(raw);
  if(!data.success||!id.safeParse(request).success)return {error:"Choose a stock line, quantity and expiry date for each entry."};
  return write("/inventory/expiry",async({sql,distributor})=>{
    await sql`SELECT assign_stock_expiry(${distributor},${request},${data.data.warehouse},${JSON.stringify(data.data.lines)}::jsonb)`;
  });
}

export async function addPurchaseSupplier(raw:unknown){
  await requireStaff();
  const name=z.string().trim().min(2).max(160).safeParse(raw);
  if(!name.success)return {error:"Enter a supplier name."};
  return write("/purchases/suppliers",async({sql,distributor})=>{
    const rows=await sql`INSERT INTO suppliers(distributor_id,name) SELECT id,${name.data} FROM distributors WHERE code=${distributor}
      ON CONFLICT(distributor_id,name) DO NOTHING RETURNING id`;
    if(!rows.length) throw Object.assign(new Error("Supplier already exists."),{code:"P0001"});
  });
}

export async function removePurchaseDrafts(raw:unknown){
  await requireStaff();
  const data=z.object({targets:z.array(z.object({id,version:z.string().max(80)})).min(1).max(100),reason}).safeParse(raw);
  if(!data.success)return {error:"Select up to 100 drafts and enter a reason."};
  return write("/purchases/orders",async({sql,distributor})=>{
    await sql`SELECT delete_purchase_drafts(${distributor},${JSON.stringify(data.data.targets)}::jsonb,${data.data.reason})`;
  });
}

export async function changeGoodsReceiptDraft(target:string,operation:"post"|"delete",receivedOn?:unknown){
  await requireStaff();
  if(!id.safeParse(target).success||!(operation==="post"||operation==="delete"))return {error:"Choose a receipt draft."};
  if(operation==="post"&&!z.iso.date().safeParse(receivedOn).success)return {error:"Choose a received date."};
  return write("/purchases/goods-received",async({sql,distributor})=>{
    if(operation==="post")await sql`SELECT post_saved_goods_receipt(${distributor},${target},${String(receivedOn)}::date)`;
    else await sql`SELECT discard_goods_receipt_draft(${distributor},${target})`;
  });
}

export async function correctPurchaseReturnReason(target:string,raw:unknown){
  await requireStaff();
  const explanation=reason.safeParse(raw);
  if(!id.safeParse(target).success||!explanation.success)return {error:"Enter a reason between 3 and 500 characters."};
  return write("/purchases/returns",async({sql,distributor})=>{
    await sql`SELECT correct_purchase_return_reason(${distributor},${target},${explanation.data})`;
  });
}
