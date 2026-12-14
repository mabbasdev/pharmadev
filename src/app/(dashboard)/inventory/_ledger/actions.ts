"use server";
import { requireStaff,requireWorkspace } from "@/lib/auth/access";

import { after } from "next/server";
import { sendPendingSaleNotices } from "@/lib/sellers/sale-notices";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { localPostgresEnabled } from "@/lib/db/local-postgres";
import { developmentConnection, workspaceConfigured } from "@/lib/db/development";
import { routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";
import type { SaleQuote } from "@/lib/inventory/ledger-types";

const id = z.uuid();
const count = z.coerce.number().int().min(1).max(1000000);
const money = z.string().regex(/^\d{1,10}(\.\d{1,4})?$/);
const percent = z.number().min(0).max(100);
const reason = z.string().trim().min(3).max(500);
const reference = z.string().trim().max(100);
const expected = z.string().regex(/^\d{1,18}$/);
const storage = z.object({ warehouseId: id, reference });
const item = z.object({ medicineId: id, quantity: count });
const priced = item.extend({unitPrice:money.nullable()});
const uniqueItems = <T extends {medicineId:string}>(items: T[]) => new Set(items.map(i=>i.medicineId)).size===items.length;
const groupFields = z.object({ version:z.string().max(80).nullable(), name:z.string().trim().min(1).max(120),
  code:z.string().max(32).regex(/^(?:[A-Za-z0-9-]+|LOT-[0-9]+-(?:0[1-9]|1[0-2]):[0-9]{4})$/i).nullable(), items:z.array(priced).min(1).max(100).refine(uniqueItems) });
const archiveGroup = z.object({archive:z.literal(true),version:z.string().min(1).max(80)});
const cart = z.object({
  warehouseId: id, items: z.array(item.extend({ discount: percent, taxRate: percent.optional(), unitPrice: money.optional(), rememberPrice: z.literal(true).optional() }).refine(i=>!i.rememberPrice||i.unitPrice!==undefined)).min(1).max(250),
  discount: percent, taxRate: percent, customerId:id.nullable().optional(),
});
const documents = {
  receipt: { path: "/purchases/goods-received", schema: storage.extend({
    payment:z.object({amount:money,method:z.enum(["Cash","Bank transfer","Card","Mobile","Other"])}).optional(), supplierReference:reference.nullable().optional(), receivedOn:z.iso.date().optional(), mode: z.enum(["purchase", "opening", "reconcile"]), supplierId: id.nullable(), vendorName:z.string().trim().min(2).max(160).nullable().optional(), orderId: id.nullable().optional(),
    items: z.array(item.extend({ lot: z.string().trim().max(80), expiresOn: z.iso.date().nullable(), expiresTime:z.iso.time({precision:-1}).nullable().optional(),
      unitCost: money, sellingPrice: money.nullable(), warrantyPrice: money.nullable().optional() }).refine(i=>!!i.lot===!!i.expiresOn && (!i.expiresTime||!!i.expiresOn) && (!i.warrantyPrice||!!i.lot))).min(1).max(100),
  }) },
  adjustment: { path: "/inventory/adjustments", schema: storage.extend({
    layerId: id, reason, expectedQuantity: expected, countedQuantity: expected,
  }) },
  dispatch: { path: "/inventory/transfers", schema: z.union([
    storage.extend({destinationId:id,groupId:id,groupVersion:z.string().min(1).max(80)}),
    storage.extend({destinationId:id,items:z.array(item).min(1).max(100).refine(uniqueItems)}),
  ]) },
  transfer_return: { path: "/inventory/transfers", schema: z.object({ dispatchId: id, reference, reason }) },
  transfer_receipt: { path: "/inventory/transfers", schema: z.object({ dispatchId: id, reference }) },
  sale: { path: "/sales/pos", schema: cart.extend({
    walkInNote:z.string().trim().max(500).optional(),
    payment: z.enum(["cash", "card", "mobile"]), paidAmount:z.string().regex(/^\d{1,22}(\.\d{1,2})?$/),
    previousPayments:z.array(z.object({saleId:id,amount:z.string().regex(/^\d{1,22}(\.\d{1,4})?$/)})).max(50)
      .refine(items=>new Set(items.map(item=>item.saleId)).size===items.length).optional(),
    quotedLines: z.array(z.object({ layerId: id, name: z.string(), lot: z.string(), quantity: count, unitPrice: money, pricingTier: z.literal("warranty").optional(), pricingLicense: z.string().max(100).optional(), lineTaxRate: money.optional(), itemDiscount: money.optional(), lineTax: z.string().regex(/^\d+(\.\d{1,4})?$/).optional(), revenue: z.string().regex(/^\d+(\.\d{1,4})?$/) })).min(1),
    quotedTotal: z.string().regex(/^\d+(\.\d{1,4})?$/),
  }).refine(sale=>!sale.customerId||!sale.walkInNote) },
} as const;
const entities = {
  order: { path: "/purchases/orders", schema: z.object({ templateId:id.nullable(), sourceVersion:z.string().nullable(),
    sourceKind:z.enum(["group","template"]).nullable(), supplierId:id, reference, orderedOn:z.iso.date().optional(), items:z.array(priced).max(100).refine(uniqueItems) })
    .refine(d=>d.templateId ? !!d.sourceKind && !!d.sourceVersion : d.items.length>0) },
  group: {path:"/inventory/batches",schema:z.union([groupFields,archiveGroup])},
  batch: { path: "/inventory/expiry", schema: z.object({ version: z.string().min(1).max(80), expiresOn:z.iso.date().optional(), expiresTime:z.iso.time({precision:-1}).nullable().optional(), held: z.boolean(), notes: z.string().trim().max(1000), lotNumber:z.string().trim().min(1).max(80).optional(), sellingPrice: money.nullable(), warrantyPrice: money.nullable().optional() }) },
  warehouse: { path: "/inventory/warehouses", schema: z.object({ version: z.string().max(80).nullable(), active: z.boolean(), name: z.string().trim().min(1).max(120), code: z.string().regex(/^[A-Za-z0-9-]{1,32}$/), location: z.string().trim().max(240) }) },
  template: { path: "/inventory/templates", schema:z.union([groupFields,archiveGroup]) },
} as const;

async function access(path: string) {
  if (!workspaceConfigured()) return false;
  return routeFeatureState(path, (await readFeatureSettings()).policies) === "available";
}

function message(error: unknown) {
  if (typeof error === "object" && error && "code" in error && "message" in error) {
    if (error.code === "P0001") return String(error.message);
    if (error.code === "23514" && "constraint" in error && error.constraint === "lot_warranty_price_range") return "Lot warranty price must be positive and below its regular price.";
    if (error.code === "23505") return "That record already exists. Refresh before retrying.";
    if (error.code === "22007" || error.code === "22008" || error.code === "22003") return "Check the dates, quantities and amounts.";
  }
  return "The operation could not be completed. Check your connection and migration 010.";
}

function refresh() {
  revalidatePath("/inventory", "layout");
  revalidatePath("/purchases", "layout");
  revalidatePath("/sales", "layout");
  revalidatePath("/reports", "layout");
  revalidatePath("/dashboard");
}

export async function saveInventoryDocument(kind: keyof typeof documents, request: string, raw: unknown) {
  const {user,seller}=await requireWorkspace();
  if(seller&&kind!=="sale")return {error:"Document access is unavailable."};
  const operation = Object.hasOwn(documents, kind) ? documents[kind] : null;
  const data = operation?.schema.safeParse(raw);
  if (!operation || !data?.success || !id.safeParse(request).success) return { error: "Check all required document fields." };
  if(seller&&"items" in data.data&&data.data.items.some(i=>"rememberPrice" in i&&i.rememberPrice))return {error:"Only the distributor can save catalog prices."};
  try {
    if (!await access(operation.path)) return { error: "Contact your administrator for access." };
    if (kind==="dispatch") return {error:"Submit shipment requests from Stock Transfers."};
    if (kind==="sale" && "customerId" in data.data && data.data.customerId && !await access("/customers/all")) return {error:"Customer access is unavailable."};
    const { sql, distributor } = developmentConnection();
    let payload: typeof data.data | (typeof data.data & { quantity: number }) = data.data;
    if (kind === "adjustment" && "countedQuantity" in data.data) {
      const { countedQuantity, expectedQuantity, reference } = data.data;
      const delta = BigInt(countedQuantity) - BigInt(expectedQuantity);
      if (delta === BigInt(0) || delta < BigInt(-1000000) || delta > BigInt(1000000)) {
        return { error: "The difference must be between 1 and 1,000,000 units in either direction." };
      }
      payload = { ...data.data, quantity: Number(delta), reference: reference || `ADJ-${request.slice(0, 12).toUpperCase()}` };
    }
    const [row] = kind==="sale"
      ? (await sql.transaction([
        sql`SELECT set_config('pharmadev.invoice_issuer',${user.name},true),set_config('pharmadev.document_operator',${user.id},true)`,
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${request}::text,1))`,
        ...(seller ? [
          sql`SELECT pharmadev_assert_seller_sale(${distributor},${user.id},${request},true)`,
          ...("previousPayments" in data.data ? (data.data.previousPayments??[]).map(payment=>
            sql`SELECT pharmadev_assert_seller_sale(${distributor},${user.id},${payment.saleId})`) : []),
        ] : []),
        localPostgresEnabled()
          ?sql`SELECT pharmadev_checkout_local(${distributor},${request},${user.id},${JSON.stringify(data.data)}::jsonb)::text AS result`
          :sql`SELECT post_pos_checkout(${distributor},${request},${JSON.stringify(data.data)}::jsonb)::text AS result`,
      ])).at(-1)!
      : kind==="receipt" ? await sql`SELECT post_new_goods_receipt(${distributor},${request},${JSON.stringify(data.data)}::jsonb)::text AS result`
      : await sql`SELECT post_inventory_document(${distributor},${request},${kind},${JSON.stringify(payload)}::jsonb)::text AS result`;
    const posted = JSON.parse(row.result) as { id: string } & Partial<SaleQuote>;
    if(kind==="sale"&&!localPostgresEnabled())after(()=>sendPendingSaleNotices(posted.id).catch(()=>console.error("Sale email queue is temporarily unavailable.")));
    refresh();
    return { posted:seller?{...posted,cost:null,profit:null}:posted };
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    const uncertain = !/^[0-9A-Z]{5}$/.test(code) || code.startsWith("08") || code==="40003";
    return { error: uncertain ? "Posting could not be confirmed. Retry the same document to check its status." : message(error), uncertain };
  }
}

export async function saveInventoryEntity(kind: keyof typeof entities, key: string, raw: unknown) {
  await requireStaff();
  const entity = Object.hasOwn(entities, kind) ? entities[kind] : null;
  const data = entity?.schema.safeParse(raw);
  if (!entity || !data?.success || !id.safeParse(key).success) return { error: "Check the required fields. Template medicines must be unique." };
  try {
    if (kind==="order" && "sourceKind" in data.data && data.data.sourceKind &&
      !await access(data.data.sourceKind==="group" ? "/inventory/batches" : "/inventory/templates")) return {error:"The selected list is unavailable."};
    if (!await access(entity.path)) return { error: "Contact your administrator for access." };
    const { sql, distributor } = developmentConnection();
    if(kind==="order") await sql`SELECT create_purchase_order(${distributor},${key},${JSON.stringify(data.data)}::jsonb)`;
    else await sql`SELECT edit_inventory_entity(${distributor},${kind},${key},${JSON.stringify(data.data)}::jsonb)`;
    refresh();
    return { id: key };
  } catch (error) { return { error: message(error) }; }
}

export async function quoteSale(raw: unknown) {
  const {seller}=await requireWorkspace();
  const data = cart.safeParse(raw);
  if (!data.success) return { error: "Select an active warehouse and at least one valid cart line." };
  try {
    if (!await access("/sales/pos")) return { error: "Contact your administrator for access." };
    const { sql, distributor } = developmentConnection();
    if (data.data.customerId && !await access("/customers/all")) return {error:"Customer access is unavailable."};
    const [row] = await sql`SELECT quote_inventory_sale(d.id,${data.data.warehouseId},${JSON.stringify(data.data)}::jsonb)::text AS quote
      FROM distributors d WHERE d.code=${distributor}`;
    const quote=JSON.parse(row.quote) as SaleQuote;
    return {quote:seller?{...quote,cost:null,profit:null}:quote};
  } catch (error) { return { error: message(error) }; }
}

export async function saveGoodsReceiptDraft(request:string,raw:unknown){
  await requireStaff();
  const data=documents.receipt.schema.safeParse(raw);
  if(!data.success||!id.safeParse(request).success)return {error:"Check all required receipt fields."};
  const {payment,...draft}=data.data;
  if(payment&&Number(payment.amount)>0)return {error:"Leave Amount paid now blank when saving a draft."};
  try{
    if(!await access(documents.receipt.path))return {error:"Contact your administrator for access."};
    const {sql,distributor}=developmentConnection();
    await sql`SELECT save_goods_receipt_draft(${distributor},${request},${JSON.stringify(draft)}::jsonb)`;
    refresh();
    return {};
  }catch(error){
    const code=typeof error==="object"&&error&&"code" in error?String(error.code):"";
    return {error:code==="42702"||code==="42883"||code==="42P01"
      ?"Receipt drafts require migration 020 on the database used by this app."
      :code==="P0001"?message(error):"Could not save the receipt draft. Verify the connection and migration 020.",
      uncertain:!code||code.startsWith("08")||code==="40003"};
  }
}
