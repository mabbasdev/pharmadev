import "server-only";
import { createHash } from "node:crypto";
import { developmentConnection } from "@/lib/db/development";
import { businessZone,dateBucket,type TimeRange } from "@/lib/business-period";

export const sellerIdPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type Seller = {
  id:string; name:string; email:string; phone:string; joined_at:string; archived_at:string|null; revoked:boolean; avatar:string|null;
};

export async function readSellers(id?:string) {
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT s.user_id AS id,u.name,u.email,s.phone,u."createdAt"::text AS joined_at,
      s.archived_at::text,a.revoked_at IS NOT NULL AS revoked,p.url AS avatar
    FROM pharmadev_sellers s JOIN distributors d ON d.id=s.distributor_id
    JOIN pharmadev_auth_user u ON u.id=s.user_id JOIN pharmadev_access_account a ON a.user_id=s.user_id
    LEFT JOIN profile_images p ON p.distributor_id=s.distributor_id AND p.profile_id::text=s.user_id
    WHERE d.code=${distributor} AND (${id??null}::text IS NULL OR s.user_id=${id??null})
    ORDER BY s.archived_at NULLS FIRST,lower(u.name),u.id` as Seller[];
}

export async function sellerTasks(id:string) {
  const {sql}=developmentConnection();
  return await sql`SELECT id,title,completed FROM pharmadev_seller_tasks WHERE user_id=${id}
    ORDER BY completed,created_at DESC LIMIT 100` as {id:string;title:string;completed:boolean}[];
}

export type SellerMetric={operator:string;name:string;currency:string;sales:number;returns:number;revenue:string;credits:string;net:string};

export async function sellerMetrics(range:TimeRange, seller?:string) {
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT coalesce(original.operator_user_id,'legacy') AS operator,
    coalesce(u.name,'Historical sales') AS name,e.currency,
    count(*) FILTER(WHERE e.event_type='Sale' AND replacement.replacement_id IS NULL)::int AS sales,
    count(*) FILTER(WHERE e.event_type IN ('Refund','Reversal'))::int AS returns,
    coalesce(sum(e.sales),0)::text AS revenue,
    (-coalesce(sum(e.net) FILTER(WHERE e.event_type IN ('Refund','Reversal')),0))::text AS credits,
    coalesce(sum(e.net),0)::text AS net
    FROM detailed_sales_report e JOIN distributors d ON d.id=e.distributor_id
    JOIN inventory_documents original ON original.id=e.sale_id
    LEFT JOIN pharmadev_auth_user u ON u.id=original.operator_user_id
    LEFT JOIN sale_revisions replacement ON replacement.replacement_id=e.document_id
    WHERE d.code=${distributor} AND e.posted_at >= (${range.from}::date::timestamp AT TIME ZONE ${businessZone})
      AND e.posted_at < ((${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone})
      AND (${seller??null}::text IS NULL OR original.operator_user_id=${seller??null})
    GROUP BY original.operator_user_id,u.name,e.currency ORDER BY name,e.currency` as SellerMetric[];
}

export function sellerShareHash(token:string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function readSellerShare(token:string) {
  if(!/^[\w-]{43}$/.test(token))return null;
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT s.user_id AS id,u.name,l.expires_at::text
    FROM pharmadev_seller_shares l JOIN pharmadev_sellers s ON s.user_id=l.seller_id
    JOIN distributors d ON d.id=s.distributor_id JOIN pharmadev_auth_user u ON u.id=s.user_id
    WHERE d.code=${distributor} AND l.token_hash=${sellerShareHash(token)}
      AND l.expires_at>now() AND l.revoked_at IS NULL`;
  return row as {id:string; name:string; expires_at:string}|undefined ?? null;
}

export async function sellerSaleLines(seller:string,range:TimeRange){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT n.invoice_number,i.posted_at::text,i.currency,coalesce(i.details->>'customer','Walk-in') AS customer,
    coalesce(i.operator_name,n.sales_snapshot->>'issuer','') AS seller,
    coalesce(line.value->>'name','') AS medicine,coalesce(nullif(line.value->>'lot',''),'—') AS lot,
    n.sales_snapshot->'expiries'->>(line.value->>'layerId') AS expiry,
    line.value->>'quantity' AS quantity,line.value->>'unitPrice' AS unit_price,line.value->>'revenue' AS amount,
    CASE WHEN n.archived_at IS NOT NULL THEN 'Archived' ELSE 'Posted' END AS status
    FROM inventory_documents i JOIN distributors d ON d.id=i.distributor_id
    JOIN sale_invoice_numbers n ON n.sale_id=i.id
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(i.result->'lines')='array' THEN i.result->'lines' ELSE '[]'::jsonb END)
      WITH ORDINALITY AS line(value,ord)
    WHERE d.code=${distributor} AND i.kind='sale' AND i.operator_user_id=${seller}
      AND i.posted_at >= (${range.from}::date::timestamp AT TIME ZONE ${businessZone})
      AND i.posted_at < ((${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone})
    ORDER BY i.posted_at DESC,i.id,line.ord LIMIT 5001`;
}

export type SellerTrend={currency:string;period:string;net:string;sales:number;returns:number};

export async function sellerTrend(id:string,range:TimeRange){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT e.currency,
    to_char(date_trunc(${dateBucket(range)},e.posted_at AT TIME ZONE ${businessZone}),'YYYY-MM-DD HH24:MI') AS period,
    sum(e.net)::text AS net,
    count(*) FILTER(WHERE e.event_type='Sale' AND replacement.replacement_id IS NULL)::int AS sales,
    count(*) FILTER(WHERE e.event_type IN ('Refund','Reversal'))::int AS returns
    FROM detailed_sales_report e JOIN distributors d ON d.id=e.distributor_id
    JOIN inventory_documents original ON original.id=e.sale_id
    LEFT JOIN sale_revisions replacement ON replacement.replacement_id=e.document_id
    WHERE d.code=${distributor} AND original.operator_user_id=${id}
      AND e.posted_at >= (${range.from}::date::timestamp AT TIME ZONE ${businessZone})
      AND e.posted_at < ((${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone})
    GROUP BY e.currency,period ORDER BY e.currency,period` as SellerTrend[];
}

export async function sellerCustomers(id:string){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT c.id,c.name,c.customer_code,c.kind,c.joined_at::text FROM pos_customers c
    JOIN distributors d ON d.id=c.distributor_id WHERE d.code=${distributor} AND created_by=${id}
      AND c.archived_at IS NULL AND c.deleted_at IS NULL ORDER BY c.joined_at DESC,c.id LIMIT 6` as {id:string;name:string;customer_code:string;kind:string;joined_at:string}[];
}
