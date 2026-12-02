import "server-only";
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
  const [row] = await sql`SELECT s.appearance::text FROM invoice_settings s
    JOIN distributors d ON d.id=s.distributor_id WHERE d.code=${distributor}`;
  return { ...invoiceDefaults, ...(row ? JSON.parse(row.appearance) : {}) } as InvoiceSettings;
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
