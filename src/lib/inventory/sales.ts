import "server-only";
import { sellerScope } from "@/lib/auth/access";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { developmentConnection } from "@/lib/db/development";
import { invoiceDefaults, defaultSaleHidden, saleColumns, type InvoiceSettings, type SaleColumn } from "./invoices";

const preferenceCookie = "pharmadev-sales-profile";

async function readProfile() {
  const profile = (await cookies()).get(preferenceCookie)?.value;
  return profile && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(profile) ? profile : null;
}

export async function readInvoiceSettings() {
  const { sql, distributor } = developmentConnection();
  const [row] = await sql`SELECT d.name,s.appearance::text FROM distributors d
    LEFT JOIN invoice_settings s ON d.id=s.distributor_id WHERE d.code=${distributor}`;
  return { ...invoiceDefaults, ...(row?.appearance ? JSON.parse(row.appearance) : {}), merchant:row?.name??invoiceDefaults.merchant } as InvoiceSettings;
}

export async function readSaleColumns() {
  const profile = await readProfile();
  if (!profile) return defaultSaleHidden;
  const { sql, distributor } = developmentConnection();
  const [row] = await sql`SELECT p.hidden_columns::text FROM sale_table_preferences p
    JOIN distributors d ON d.id=p.distributor_id WHERE d.code=${distributor} AND p.profile_id=${profile}`;
  if (!row) return defaultSaleHidden;
  return (JSON.parse(row.hidden_columns) as string[]).filter((key): key is SaleColumn => Object.hasOwn(saleColumns,key));
}

export async function writeSaleColumns(hidden: SaleColumn[]) {
  const existing = await readProfile();
  const profile = existing ?? randomUUID();
  const { sql, distributor } = developmentConnection();
  await sql`INSERT INTO sale_table_preferences(distributor_id,profile_id,hidden_columns)
    SELECT id,${profile},${JSON.stringify(hidden)}::jsonb FROM distributors WHERE code=${distributor}
    ON CONFLICT (distributor_id,profile_id) DO UPDATE SET hidden_columns=excluded.hidden_columns`;
  if (!existing) (await cookies()).set(preferenceCookie,profile,{httpOnly:true,sameSite:"lax",path:"/sales",maxAge:31536000});
}

export async function readSaleReturns(offset:number) {
  const { sql, distributor } = developmentConnection();
  return await sql`SELECT s.sale_id AS id,n.invoice_number,i.currency, i.details->>'customer' AS customer,
    reversal.posted_at::text,s.reason,s.refunded_amount::text,s.method,coalesce((reversal.details->>'restocked')::boolean,false) AS restocked
    FROM sale_reversals s JOIN distributors d ON d.id=s.distributor_id
    JOIN inventory_documents i ON i.id=s.sale_id JOIN inventory_documents reversal ON reversal.id=s.document_id
    JOIN sale_invoice_numbers n ON n.sale_id=s.sale_id WHERE d.code=${distributor} AND s.refunded_amount>0
    ORDER BY reversal.posted_at DESC,reversal.id DESC LIMIT 51 OFFSET ${offset}` as {id:string;invoice_number:string;currency:string;customer:string|null;posted_at:string;reason:string;refunded_amount:string;method:string;restocked:boolean}[];
}

export type RefundableLine=import("./refund-preview").RefundAllocation & {name:string;unit_price:string;lot:string|null;credited_net:string;credited_tax:string};
export async function readRefundableLines(saleId:string) {
  const scope=await sellerScope();
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT l.id::text,coalesce(
      (SELECT e->>'name' FROM jsonb_array_elements(i.result->'lines') e WHERE e->>'layerId'=l.layer_id::text LIMIT 1),m.name) AS name,
    (-l.quantity_delta)::int AS sold,(-l.quantity_delta-coalesce(used.quantity,0))::int AS remaining,
    l.unit_selling_price::text AS unit_price,l.revenue::text AS net,
    (SELECT e->>'lineTax' FROM jsonb_array_elements(i.result->'lines') e WHERE e->>'layerId'=l.layer_id::text LIMIT 1) AS tax,
    coalesce(used.net,0)::text AS previously_credited_net,coalesce(used.tax,0)::text AS previously_credited_tax,
    credits.net::text AS credited_net,credits.tax::text AS credited_tax,
    CASE WHEN NOT b.unbatched THEN b.lot_number END AS lot
    FROM inventory_ledger l JOIN distributors d ON d.id=l.distributor_id
    JOIN inventory_documents i ON i.id=l.document_id AND i.kind='sale'
    JOIN sale_invoice_numbers n ON n.sale_id=i.id AND n.archived_at IS NULL
    JOIN inventory_cost_layers c ON c.id=l.layer_id
    JOIN inventory_batches b ON b.id=c.batch_id JOIN medicines m ON m.id=b.medicine_id
    LEFT JOIN LATERAL (SELECT sum(quantity) AS quantity,sum(net) AS net,sum(tax) AS tax FROM pos_item_refund_lines WHERE original_line=l.id) used ON true
    CROSS JOIN LATERAL (SELECT coalesce(sum(net),0) AS net,coalesce(sum(tax),0) AS tax
      FROM pos_item_refunds WHERE distributor_id=i.distributor_id AND sale_id=i.id) credits
    WHERE d.code=${distributor} AND i.id=${saleId} AND (${scope}::text IS NULL OR i.operator_user_id=${scope}) AND -l.quantity_delta>coalesce(used.quantity,0)
      AND NOT EXISTS(SELECT 1 FROM sale_reversals WHERE sale_id=i.id)
    ORDER BY l.id` as RefundableLine[];
}

export type ItemRefund={id:string;sale_id:string;reference:string;reason:string;issuer:string|null;method:string|null;net:string;tax:string;payout:string;
  posted_at:string;currency:string;customer:string|null;units:number};
export async function readItemRefunds({saleId,refundId,offset=0}:{saleId?:string;refundId?:string;offset?:number}={}) {
  const scope=await sellerScope();
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT r.id,r.sale_id,r.reference,r.reason,r.issued_by AS issuer,r.method,r.net::text,r.tax::text,r.payout::text,g.posted_at::text,g.currency,
    s.details->>'customer' AS customer,(SELECT sum(l.quantity)::int FROM pos_item_refund_lines l WHERE l.refund_id=r.id) AS units
    FROM pos_item_refunds r JOIN distributors d ON d.id=r.distributor_id
    JOIN inventory_documents g ON g.id=r.id JOIN inventory_documents s ON s.id=r.sale_id
    WHERE d.code=${distributor} AND (${scope}::text IS NULL OR s.operator_user_id=${scope}) AND (${saleId??null}::uuid IS NULL OR r.sale_id=${saleId??null}::uuid)
       AND (${refundId??null}::uuid IS NULL OR r.id=${refundId??null}::uuid)
    ORDER BY g.posted_at DESC,r.id DESC LIMIT 51 OFFSET ${offset}` as ItemRefund[];
}

export async function readRefundLines(id:string) {
  const scope=await sellerScope();
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT l.name,l.quantity,l.net::text,l.tax::text,l.restocked,g.unit_selling_price::text AS unit_price,
      CASE WHEN NOT b.unbatched THEN b.lot_number END AS lot,g.layer_id AS layer_id
    FROM pos_item_refund_lines l JOIN pos_item_refunds r ON r.id=l.refund_id JOIN distributors d ON d.id=r.distributor_id
    JOIN inventory_ledger g ON g.id=l.original_line JOIN inventory_cost_layers c ON c.id=g.layer_id JOIN inventory_batches b ON b.id=c.batch_id
    WHERE d.code=${distributor} AND r.id=${id} AND (${scope}::text IS NULL OR EXISTS(SELECT FROM inventory_documents s WHERE s.id=r.sale_id AND s.operator_user_id=${scope})) ORDER BY l.original_line` as
      {name:string;quantity:number;net:string;tax:string|null;restocked:boolean;unit_price:string;lot:string|null;layer_id:string}[];
}

export async function readDelivery(id:string) {
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT p.destination::text,p.dispatched_at::text,(i.details->>'customerId') IS NOT NULL AS has_customer
    FROM inventory_documents i JOIN distributors d ON d.id=i.distributor_id LEFT JOIN pos_delivery_dispatches p ON p.sale_id=i.id
    WHERE d.code=${distributor} AND i.id=${id} AND i.kind='sale'`;
  return {hasCustomer:row?.has_customer===true,dispatchedAt:row?.dispatched_at??null,
    location:row?.destination?JSON.parse(row.destination) as import("./delivery").DeliveryLocation:null};
}
