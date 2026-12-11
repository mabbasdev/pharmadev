import "server-only";
import { sellerScope } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import type { CustomerGroup,POSCustomer,ShipmentRequest } from "./shop-types";

export async function readCustomerDirectory(includeLocation=false,includeArchived=false) {
  const {sql,distributor}=developmentConnection();
  const [customers,groups]=await sql.transaction([
    sql`SELECT c.id,c.customer_code,c.license_number,c.license_expires_on::text,c.contact_email,c.contact_name,c.name,c.phone,c.kind,c.group_id,c.archived_at::text,CASE WHEN ${includeLocation} THEN c.delivery_address ELSE '' END AS delivery_address,
      CASE WHEN ${includeLocation} THEN c.delivery_lat::text END AS delivery_lat,CASE WHEN ${includeLocation} THEN c.delivery_lng::text END AS delivery_lng,g.name AS group_name,coalesce(g.discount,0)::text AS discount
      FROM pos_customers c JOIN distributors d ON d.id=c.distributor_id
      LEFT JOIN pos_customer_groups g ON (g.distributor_id,g.id)=(c.distributor_id,c.group_id) WHERE d.code=${distributor} AND c.deleted_at IS NULL AND (${includeArchived} OR c.archived_at IS NULL) ORDER BY c.name,c.id`,
    sql`SELECT g.id,g.name,g.discount::text FROM pos_customer_groups g JOIN distributors d ON d.id=g.distributor_id WHERE d.code=${distributor} ORDER BY g.name`,
  ]);
  return {customers:customers as POSCustomer[],groups:groups as CustomerGroup[]};
}

export async function readShipmentRequests(id?:string) {
  const {sql,distributor}=developmentConnection();
  const rows=await sql`SELECT q.id,w.name AS source,v.name AS destination,q.source_id AS warehouse_id,q.destination_id,
    q.reference,q.state,q.submitted_at::text,q.decided_at::text,coalesce((q.selection->>'relocate')::boolean,false) AS relocate,
    (q.selection->'items')::text AS items,
    CASE WHEN q.state='pending' THEN 'Pending approval' WHEN q.state='rejected' THEN 'Rejected'
       WHEN r.kind='transfer_receipt' THEN 'Received' WHEN r.kind='transfer_return' THEN 'Returned' ELSE 'In transit' END AS status
    FROM inventory_shipment_requests q JOIN distributors d ON d.id=q.distributor_id
    JOIN warehouses w ON (w.distributor_id,w.id)=(q.distributor_id,q.source_id)
    JOIN warehouses v ON (v.distributor_id,v.id)=(q.distributor_id,q.destination_id)
    LEFT JOIN inventory_documents r ON r.dispatch_id=q.id
    WHERE d.code=${distributor} AND (${id??null}::uuid IS NULL OR q.id=${id??null}::uuid)
    ORDER BY q.submitted_at DESC,q.id DESC`;
  return rows.map(({items,...row})=>({...row,items:items?JSON.parse(items):[]})) as ShipmentRequest[];
}

export async function readSalePayments(id:string) {
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT p.id,p.amount::text,p.method,p.posted_at::text FROM pos_sale_payments p
    JOIN distributors d ON d.id=p.distributor_id WHERE d.code=${distributor} AND p.sale_id=${id}
    ORDER BY p.posted_at,p.id` as {id:string;amount:string;method:string;posted_at:string}[];
}

export async function readOutstandingSales(customerId: string) {
  const seller=await sellerScope();
  const { sql, distributor } = developmentConnection();
  return await sql`SELECT a.id,n.invoice_number AS reference,i.posted_at::text,i.currency,a.total::text,a.paid::text,(a.total-a.paid)::text AS balance
    FROM pos_adjusted_accounts a JOIN inventory_documents i ON i.id=a.id JOIN distributors d ON d.id=a.distributor_id
    JOIN sale_invoice_numbers n ON n.sale_id=i.id
    LEFT JOIN sale_reversals reversal ON reversal.sale_id=i.id
    WHERE n.archived_at IS NULL AND reversal.sale_id IS NULL AND d.code=${distributor} AND i.details->>'customerId'=${customerId} AND NOT a.fully_returned AND a.total>a.paid AND (${seller}::text IS NULL OR i.operator_user_id=${seller})
    ORDER BY i.posted_at,i.id` as import("./shop-types").OutstandingSale[];
}

export async function readShipmentQueue(offset: number) {
  const { sql, distributor } = developmentConnection();
  return await sql`
    WITH transfers AS (
      SELECT q.id,q.distributor_id,q.source_id,q.destination_id,q.reference,q.submitted_at AS submitted,q.state
      FROM inventory_shipment_requests q
      UNION ALL
      SELECT i.id,i.distributor_id,i.warehouse_id,i.destination_id,coalesce(nullif(i.reference,''),left(i.id::text,8)),i.posted_at,'approved'
      FROM inventory_documents i WHERE i.kind='dispatch' AND NOT EXISTS(SELECT 1 FROM inventory_shipment_requests q WHERE q.id=i.id)
    )
    SELECT t.id,t.reference,w.name AS source,v.name AS destination,t.submitted::text,
      CASE WHEN t.state='pending' THEN 'Pending approval' WHEN t.state='rejected' THEN 'Rejected'
           WHEN r.kind='transfer_receipt' THEN 'Received' WHEN r.kind='transfer_return' THEN 'Returned' ELSE 'In transit' END AS status
    FROM transfers t JOIN distributors d ON d.id=t.distributor_id
    JOIN warehouses w ON (w.distributor_id,w.id)=(t.distributor_id,t.source_id)
    JOIN warehouses v ON (v.distributor_id,v.id)=(t.distributor_id,t.destination_id)
    LEFT JOIN inventory_documents r ON r.dispatch_id=t.id AND r.distributor_id=t.distributor_id
    WHERE d.code=${distributor}
    ORDER BY (t.state='pending') DESC,t.submitted DESC,t.id DESC LIMIT 51 OFFSET ${offset}
  ` as { id: string; reference: string; source: string; destination: string; submitted: string; status: string }[];
}
