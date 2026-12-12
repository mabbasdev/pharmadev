import "server-only";
import { createHash } from "node:crypto";
import { developmentConnection } from "@/lib/db/development";
import { statementLinkPath } from "@/lib/reporting/statement-token";

export type SupplierProfile={id:string;name:string;contact_name:string;email:string;phone:string;address:string;drug_license:string;
  license_expires_on:string|null;tax_number:string;notes:string;license_filename:string|null;share_token:string|null;share_expires_at:string|null;version:string};
export function supplierTokenHash(token:string){return createHash("sha256").update(token).digest("hex");}
export function supplierShareUrl(token:string|null,expiry:string|null){
  if(!expiry||Date.parse(expiry)<=Date.now()||!process.env.APP_PUBLIC_URL)return null;
  const path=statementLinkPath(token);
  if(!path)return null;
  try{
    const origin=new URL(process.env.APP_PUBLIC_URL);
    if(!["https:","http:"].includes(origin.protocol)||origin.username||origin.password)return null;
    return new URL(path.replace("/statement/","/shared/supplier/"),origin).href;
  }catch{return null;}
}

export async function readSupplierProfile(id:string){
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT s.id,s.name,s.contact_name,s.email,s.phone,s.address,s.drug_license,s.license_expires_on::text,
    s.tax_number,s.notes,s.license_filename,s.share_token,s.share_expires_at::text,s.profile_version::text AS version
    FROM suppliers s JOIN distributors d ON d.id=s.distributor_id WHERE d.code=${distributor} AND s.id=${id}`;
  return row as SupplierProfile|undefined;
}

export async function readSupplierDirectory(q:string,limit=51,offset=0){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT s.id,s.name,s.contact_name,s.email,s.phone,s.drug_license,s.license_expires_on::text,
    (SELECT count(*)::int FROM purchase_accounts a WHERE a.distributor_id=d.id AND a.details->>'supplierId'=s.id::text) AS purchases,
    (SELECT count(*)::int FROM medicines m WHERE m.distributor_id=d.id AND m.preferred_supplier_id=s.id AND m.archived_at IS NULL) AS linked
    FROM suppliers s JOIN distributors d ON d.id=s.distributor_id
    WHERE d.code=${distributor} AND strpos(lower(concat_ws(' ',s.name,s.contact_name,s.email,s.phone,s.drug_license)),lower(${q}))>0
    ORDER BY lower(s.name),s.id LIMIT ${limit} OFFSET ${offset}` as (Pick<SupplierProfile,"id"|"name"|"contact_name"|"email"|"phone"|"drug_license"|"license_expires_on">&{purchases:number;linked:number})[];
}

export async function readSupplierTotals(id:string){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT a.currency,count(*)::int AS receipts,coalesce(sum(a.units),0)::int AS units,
    sum(a.total-a.credit)::text AS net,sum(greatest(0,a.total-a.credit-a.paid+a.refund_due))::text AS payable,
    sum(greatest(0,a.refund_due-a.refunded))::text AS refund_due
    FROM purchase_accounts a JOIN distributors d ON d.id=a.distributor_id
    WHERE d.code=${distributor} AND a.details->>'supplierId'=${id} GROUP BY a.currency ORDER BY a.currency` as {currency:string;receipts:number;units:number;net:string;payable:string;refund_due:string}[];
}

export async function readSupplierItems(id:string,q:string,limit=51,offset=0){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT a.id AS receipt,a.reference,a.posted_at::text,m.id AS medicine_id,m.name,m.sku,
    CASE WHEN b.unbatched THEN NULL ELSE b.lot_number END AS lot,
    CASE WHEN NOT b.unbatched AND isfinite(b.expires_on) THEN b.expires_on::text END AS expiry,
    l.quantity_received AS units
    FROM purchase_accounts a JOIN distributors d ON d.id=a.distributor_id
    JOIN inventory_cost_layers l ON (l.distributor_id,l.receipt_id)=(a.distributor_id,a.id) AND l.source_layer_id IS NULL
    JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    WHERE d.code=${distributor} AND a.details->>'supplierId'=${id}
      AND strpos(lower(concat_ws(' ',m.name,m.sku,b.lot_number,a.reference)),lower(${q}))>0
    ORDER BY a.posted_at DESC,a.id,l.id LIMIT ${limit} OFFSET ${offset}` as {receipt:string;reference:string;posted_at:string;medicine_id:string;name:string;sku:string;lot:string|null;expiry:string|null;units:number}[];
}

export async function readSharedSupplier(token:string){
  if(!/^[\w-]{43}$/.test(token))return null;
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT s.id,s.name,s.share_expires_at::text FROM suppliers s JOIN distributors d ON d.id=s.distributor_id
    WHERE d.code=${distributor} AND s.share_hash=${supplierTokenHash(token)} AND s.share_expires_at>now()`;
  return row as {id:string;name:string;share_expires_at:string}|undefined;
}

export async function readPreferredMedicines(id:string){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT m.id,m.name,m.sku FROM medicines m JOIN distributors d ON d.id=m.distributor_id
    WHERE d.code=${distributor} AND m.preferred_supplier_id=${id} AND m.archived_at IS NULL
    ORDER BY m.name,m.id LIMIT 51` as {id:string;name:string;sku:string}[];
}
