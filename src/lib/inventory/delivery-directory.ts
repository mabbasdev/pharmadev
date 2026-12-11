import "server-only";
import { sellerScope } from "@/lib/auth/access";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { createHash } from "node:crypto";

export const riderImageSlots=["photo","cnic-front","cnic-back","license-front","license-back"] as const;
export type RiderImageSlot=(typeof riderImageSlots)[number];
export type Rider={
  id:string;name:string;phone:string;email:string;address:string;cnic:string;license_number:string;license_expires_on:string|null;
  vehicle:string;emergency_contact:string;verified:boolean;active:boolean;share_expires_at:string|null;version:string;delivered:number;images:RiderImageSlot[];
};
export type DeliveryRow={
  id:string;reference:string;seller_name:string;posted_at:string;customer:string;customer_code:string|null;address:string|null;phone:string|null;
  status:string;rider_id:string|null;rider:string|null;rider_phone:string|null;total:string;balance:string;currency:string;
};

export async function deliveryAccess(path:string){
  return workspaceConfigured()&&routeFeatureState(path,(await readFeatureSettings()).policies)==="available";
}

export async function readRiders(id?:string) {
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT r.id,r.name,r.phone,r.email,r.address,r.cnic,r.license_number,r.license_expires_on::text,
      r.vehicle,r.emergency_contact,r.verified,r.active,r.share_expires_at::text,r.updated_at::text AS version,
      coalesce((SELECT array_agg(img.slot ORDER BY img.slot) FROM delivery_rider_images img
       WHERE (img.distributor_id,img.rider_id)=(r.distributor_id,r.id)),'{}'::text[]) AS images,
      (SELECT count(*)::int FROM sale_rider_assignments a WHERE (a.distributor_id,a.rider_id)=(r.distributor_id,r.id)
       AND a.delivered_at IS NOT NULL) AS delivered
    FROM delivery_riders r JOIN distributors d ON d.id=r.distributor_id
    WHERE d.code=${distributor} AND (${id??null}::uuid IS NULL OR r.id=${id??null}::uuid)
    ORDER BY r.name,r.id` as Rider[];
}

export async function readDeliveryRoster(){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT r.id,r.name,r.verified FROM delivery_riders r
    JOIN distributors d ON d.id=r.distributor_id WHERE d.code=${distributor} AND r.active ORDER BY r.name,r.id` as Pick<Rider,"id"|"name"|"verified">[];
}

export async function readSaleRiderAssignment(id:string) {
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT a.rider_id AS id,a.rider_name AS name FROM sale_rider_assignments a
    JOIN distributors d ON d.id=a.distributor_id WHERE d.code=${distributor} AND a.sale_id=${id}`;
  return row as {id:string;name:string}|undefined;
}

export async function readDeliveries({riderId,query,status,limit=5001}:{riderId?:string;query?:string;status?:string;limit?:number}={}){
  const scope=await sellerScope();
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT i.id,n.invoice_number AS reference,i.posted_at::text,i.details->>'customer' AS customer,coalesce(i.operator_name,n.sales_snapshot->>'issuer','—') AS seller_name,
    coalesce(n.sales_snapshot->'customer'->>'id',c.customer_code) AS customer_code,
    coalesce(nullif(p.destination->>'address',''),nullif(n.sales_snapshot->'customer'->>'address',''),n.delivery_snapshot->>'address',c.delivery_address) AS address,
    coalesce(n.sales_snapshot->'customer'->>'phone',c.phone) AS phone,
    CASE WHEN ${riderId??null}::uuid IS NOT NULL AND a.delivered_at IS NOT NULL THEN 'delivered' ELSE f.status END AS status,
    a.rider_id,a.rider_name AS rider,a.rider_phone,
    (CASE WHEN reversal.sale_id IS NULL THEN account.total ELSE 0 END)::text AS total,
    (CASE WHEN reversal.sale_id IS NULL THEN account.total-account.paid ELSE 0 END)::text AS balance,i.currency
    FROM sale_fulfillment_status f JOIN distributors d ON d.id=f.distributor_id
    JOIN inventory_documents i ON (i.distributor_id,i.id)=(f.distributor_id,f.sale_id)
    JOIN sale_invoice_numbers n ON (n.distributor_id,n.sale_id)=(f.distributor_id,f.sale_id)
    JOIN pos_adjusted_accounts account ON (account.distributor_id,account.id)=(f.distributor_id,f.sale_id)
    LEFT JOIN sale_reversals reversal ON reversal.sale_id=f.sale_id
    LEFT JOIN sale_rider_assignments a ON (a.distributor_id,a.sale_id)=(f.distributor_id,f.sale_id)
    LEFT JOIN pos_delivery_dispatches p ON (p.distributor_id,p.sale_id)=(f.distributor_id,f.sale_id)
    LEFT JOIN pos_customers c ON c.distributor_id=f.distributor_id AND c.id::text=i.details->>'customerId'
    WHERE d.code=${distributor} AND (${scope}::text IS NULL OR i.operator_user_id=${scope}) AND (
      ( ${riderId??null}::uuid IS NOT NULL AND a.delivered_at IS NOT NULL) OR f.status='delivered' OR (f.status IN ('pending','dispatched','picked_up')
        AND n.archived_at IS NULL AND NOT account.fully_returned
        AND reversal.sale_id IS NULL))
      AND (${riderId??null}::uuid IS NULL OR a.rider_id=${riderId??null}::uuid)
      AND (${status??""}='' OR f.status=${status??""} OR (${riderId??null}::uuid IS NOT NULL AND a.delivered_at IS NOT NULL))
      AND (${query??""}='' OR strpos(lower(concat_ws(' ',n.invoice_number,i.details->>'customer',c.customer_code,a.rider_name,
        c.phone,n.sales_snapshot->'customer'->>'phone',p.destination->>'address',n.sales_snapshot->'customer'->>'address',c.delivery_address,i.operator_name,n.sales_snapshot->>'issuer')),lower(${query??""}))>0)
    ORDER BY i.posted_at DESC,i.id DESC LIMIT ${limit}` as DeliveryRow[];
}

export function riderTokenHash(token:string){
  return createHash("sha256").update(token).digest("hex");
}

export async function readSharedRider(token:string){
  if(!/^[\w-]{43}$/.test(token)||!await deliveryAccess("/delivery/riders"))return null;
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT r.name,r.verified,r.vehicle
    FROM delivery_riders r JOIN distributors d ON d.id=r.distributor_id
    WHERE d.code=${distributor} AND r.active AND r.share_hash=${riderTokenHash(token)} AND r.share_expires_at>now()`;
  return row as {name:string;verified:boolean;vehicle:string}|undefined;
}
