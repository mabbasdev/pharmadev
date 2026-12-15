import "server-only";
import type { ReturnDisposition } from "./purchase-deliveries";
import {developmentConnection} from "@/lib/db/development";

export async function readPurchases(id:string|null=null,q="",warehouse="",status="",supplier:string|null=null,offset=0,order:string|null=null){
  const {sql,distributor}=developmentConnection();
  return await sql`WITH accounts AS (
    SELECT a.*,w.name AS warehouse,
      greatest(0,a.total-a.credit-a.paid+a.refund_due) AS balance,
      CASE WHEN a.revoked THEN 'Revoked' WHEN a.total=a.credit AND a.credit>0 THEN 'Fully credited'
        WHEN a.total-a.credit-a.paid+a.refund_due<=0 THEN 'Paid' WHEN a.paid>0 THEN 'Partially paid' ELSE 'Unpaid' END AS status
    FROM purchase_accounts a JOIN warehouses w ON w.id=a.warehouse_id JOIN distributors d ON d.id=a.distributor_id WHERE d.code=${distributor}
  ) SELECT a.id,a.reference,a.supplier,a.warehouse,a.posted_at::text,a.currency,a.total::text,a.paid::text,a.balance::text,
    a.details->>'receivedOn' AS received_on,a.details->>'supplierReference' AS supplier_reference,
    a.refunded::text,a.credit::text,(a.total-a.credit)::text AS net,a.units::int,a.status,a.revoked,a.details->>'orderId' AS order_id,a.details->>'vendorName' AS vendor,
    a.details->>'supplierId' AS supplier_id,o.reference AS order_reference,CASE WHEN o.closed_at IS NULL THEN o.updated_at::text END AS open_order_version,p.part::int AS part
  FROM accounts a
    LEFT JOIN purchase_delivery_parts p ON (p.distributor_id,p.id)=(a.distributor_id,a.id)
    LEFT JOIN inventory_order_drafts o ON o.distributor_id=a.distributor_id AND o.id::text=p.order_id
    WHERE (${id}::uuid IS NULL OR a.id=${id}::uuid)
    AND (${supplier}::text IS NULL OR a.details->>'supplierId'=${supplier})
    AND (${order}::text IS NULL OR a.details->>'orderId'=${order})
    AND (${warehouse}='' OR a.warehouse_id::text=${warehouse})
    AND (${status}='' OR a.status=${status} OR (${status}='pending' AND NOT a.revoked AND a.balance>0))
    AND (${q}='' OR strpos(lower(concat_ws(' ',a.reference,a.supplier,a.warehouse,o.reference)),lower(${q}))>0)
  ORDER BY a.posted_at DESC,a.id DESC LIMIT CASE WHEN ${order}::text IS NULL THEN 51 END OFFSET ${offset}` as Purchase[];
}
export type Purchase={id:string;reference:string;supplier:string;warehouse:string;posted_at:string;currency:string;total:string;paid:string;
  received_on:string|null;supplier_reference:string|null;balance:string;refunded:string;credit:string;net:string;units:number;status:string;revoked:boolean;order_id:string|null;vendor:string|null;supplier_id:string|null;order_reference:string|null;open_order_version:string|null;part:number|null};

export async function readPurchaseLines(id:string,available=false){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT l.id,m.name,m.sku,t.name AS medicine_type,CASE WHEN b.unbatched THEN '' ELSE b.lot_number END AS lot,
    CASE WHEN NOT b.unbatched AND isfinite(b.expires_on) THEN b.expires_on::text END AS expiry,
    l.unit_cost::text,l.quantity_received AS units,
    coalesce(s.quantity,0)::int AS available,
    coalesce((SELECT sum(-g.quantity_delta) FROM purchase_returns pr
      JOIN inventory_ledger g ON g.distributor_id=pr.distributor_id AND g.document_id=pr.id
      JOIN inventory_cost_layers child ON child.id=g.layer_id AND child.distributor_id=g.distributor_id
      WHERE pr.distributor_id=a.distributor_id AND pr.purchase_id=a.id AND coalesce(child.source_layer_id,child.id)=root.id),0)::int AS returned
    FROM purchase_accounts a JOIN distributors d ON d.id=a.distributor_id
    JOIN inventory_cost_layers root ON root.distributor_id=a.distributor_id AND root.receipt_id=a.id
    JOIN inventory_cost_layers l ON l.distributor_id=root.distributor_id AND (l.id=root.id OR (${available} AND l.source_layer_id=root.id))
    JOIN inventory_batches b ON b.id=l.batch_id JOIN medicines m ON m.id=b.medicine_id
    LEFT JOIN medicine_types t ON t.code=m.medicine_type_code
    LEFT JOIN inventory_layer_balances s ON s.distributor_id=a.distributor_id AND s.layer_id=l.id AND s.warehouse_id=a.warehouse_id
    WHERE d.code=${distributor} AND a.id=${id} AND (NOT ${available} OR s.quantity>0) ORDER BY m.name,b.lot_number,l.id` as PurchaseLine[];
}
export type PurchaseLine={id:string;name:string;sku:string;medicine_type:string|null;lot:string;unit_cost:string;expiry:string|null;units:number;available:number;returned:number};

export async function readPurchaseReturns(id:string|null=null,purchase:string|null=null,q="",offset=0,status="",limit=51){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT r.id,r.purchase_id,a.reference AS purchase_reference,a.supplier,i.reference,i.currency,i.posted_at::text,coalesce(correction.reason,r.reason) AS reason,r.revoked,
    r.amount::text,r.refund_due::text,totals.paid::text,(r.refund_due-totals.paid)::text AS balance,
    a.details->>'orderId' AS order_id,decision.disposition,
    state.label AS status
  FROM purchase_returns r JOIN distributors d ON d.id=r.distributor_id JOIN purchase_accounts a ON a.id=r.purchase_id
    JOIN inventory_documents i ON i.id=r.id
    CROSS JOIN LATERAL(SELECT coalesce(sum(p.amount),0) AS paid FROM purchase_settlements p WHERE p.distributor_id=r.distributor_id AND p.document_id=r.id) totals
    LEFT JOIN LATERAL (SELECT h.after_values->>'reason' AS reason FROM inventory_metadata_audit h
      WHERE h.distributor_id=r.distributor_id AND h.entity_id=r.id AND h.entity_type='purchase_return'
      ORDER BY h.id DESC LIMIT 1) correction ON true
    LEFT JOIN LATERAL (
      SELECT h.snapshot->>'return_disposition' AS disposition FROM purchase_order_history h
      WHERE h.distributor_id=r.distributor_id AND h.order_id::text=a.details->>'orderId'
        AND h.snapshot->>'return_id'=r.id::text ORDER BY h.id DESC LIMIT 1
    ) decision ON true
    CROSS JOIN LATERAL (SELECT CASE WHEN r.refund_due=0 THEN 'Credit only' WHEN totals.paid=r.refund_due THEN 'Refunded'
      WHEN totals.paid>0 THEN 'Partially refunded' ELSE 'Refund due' END AS label) state
  WHERE d.code=${distributor} AND (${id}::uuid IS NULL OR r.id=${id}::uuid)
    AND (${purchase}::uuid IS NULL OR r.purchase_id=${purchase}::uuid)
    AND (${q}='' OR strpos(lower(concat_ws(' ',i.reference,a.reference,a.supplier,coalesce(correction.reason,r.reason))),lower(${q}))>0)
    AND (${status}='' OR state.label=${status} OR (${status}='Outstanding refunds' AND r.refund_due>totals.paid))
  ORDER BY i.posted_at DESC,i.id DESC LIMIT ${limit} OFFSET ${offset}` as PurchaseReturn[];
}
export type PurchaseReturn={id:string;purchase_id:string;purchase_reference:string;supplier:string;reference:string;currency:string;posted_at:string;
  reason:string;revoked:boolean;amount:string;refund_due:string;paid:string;balance:string;status:string;order_id:string|null;disposition:ReturnDisposition|null};
export async function readPurchaseHistory(document:string){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT s.id,s.amount::text,s.method,s.posted_at::text FROM purchase_settlements s JOIN distributors d ON d.id=s.distributor_id
    WHERE d.code=${distributor} AND s.document_id=${document} ORDER BY s.posted_at DESC` as {id:string;amount:string;method:string;posted_at:string}[];
}
export async function readOrderHistory(order:string){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT h.action,h.reason,h.posted_at::text,h.snapshot->>'reference' AS reference,h.snapshot->>'return_id' AS return_id,
    (SELECT sum((x->>'quantity')::numeric*(x->>'unitPrice')::numeric) FROM jsonb_array_elements(h.snapshot->'items') x)::text AS total,
    h.snapshot->'items' AS items FROM purchase_order_history h JOIN distributors d ON d.id=h.distributor_id
  WHERE d.code=${distributor} AND h.order_id=${order} ORDER BY h.id DESC` as {action:string;reason:string|null;posted_at:string;reference:string;return_id:string|null;total:string|null;items:import("./ledger-types").TemplateItem[]}[];
}

export async function readSuppliers(id:string|null=null,q=""){
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT s.id,s.name,count(a.id)::int AS purchases,coalesce(sum(a.units),0)::int AS units
    FROM suppliers s JOIN distributors d ON d.id=s.distributor_id
    LEFT JOIN purchase_accounts a ON a.distributor_id=s.distributor_id AND a.details->>'supplierId'=s.id::text
    WHERE d.code=${distributor} AND (${id}::uuid IS NULL OR s.id=${id}::uuid)
      AND (${q}='' OR strpos(lower(s.name),lower(${q}))>0)
    GROUP BY s.id ORDER BY s.name` as {id:string;name:string;purchases:number;units:number}[];
}

export async function suggestPurchaseReference(prefix:"PO"|"GR"|"VEND",order?:string) {
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT CASE WHEN ${prefix}='GR' THEN suggested_goods_receipt(id,${order??null}::uuid) WHEN ${prefix}='VEND' THEN suggested_vendor_receipt(id) ELSE next_purchase_reference(id,${prefix}) END AS reference FROM distributors WHERE code=${distributor}`;
  return String(row?.reference??prefix+"-1");
}

export async function readOrderAccount(id:string){
  const {sql,distributor}=developmentConnection();
  const [[totals],history]=await Promise.all([
    sql`SELECT count(a.id)::int AS receipts,coalesce(sum(a.total),0)::text AS total,
      coalesce(sum(a.paid),0)::text AS paid,coalesce(sum(a.credit),0)::text AS credit,
      coalesce(sum(a.refunded),0)::text AS refunded,
      coalesce(sum(a.refund_due-a.refunded),0)::text AS refund_due,
      coalesce(sum(greatest(0,a.total-a.credit-a.paid+a.refund_due)),0)::text AS due
      FROM purchase_accounts a JOIN distributors d ON d.id=a.distributor_id
      WHERE d.code=${distributor} AND a.details->>'orderId'=${id}`,
    sql`SELECT s.id,s.amount::text,s.method,s.posted_at::text,a.id AS receipt_id,a.reference,
      r.id AS return_id
      FROM purchase_settlements s JOIN distributors d ON d.id=s.distributor_id
      LEFT JOIN purchase_returns r ON r.distributor_id=s.distributor_id AND r.id=s.document_id
      JOIN purchase_accounts a ON a.distributor_id=s.distributor_id AND a.id=coalesce(r.purchase_id,s.document_id)
      WHERE d.code=${distributor} AND a.details->>'orderId'=${id}
      ORDER BY s.posted_at DESC,s.id DESC`,
  ]);
  return {totals:totals as {receipts:number;total:string;paid:string;credit:string;refunded:string;refund_due:string;due:string},
    history:history as {id:string;amount:string;method:string;posted_at:string;receipt_id:string;reference:string;return_id:string|null}[]};
}

export async function readGoodsReceiptDrafts(id?:string,q=""){
  const {sql,distributor}=developmentConnection();
  return await sql`
    SELECT draft.id,draft.created_at::text, draft.payload->>'reference' AS reference,
      w.name AS warehouse,coalesce(draft.payload->>'vendorName',s.name) AS supplier,
      o.reference AS order_reference,draft.payload->>'orderId' AS order_id,draft.payload->>'mode' AS mode,
      lines.units,lines.total,lines.items
    FROM goods_receipt_drafts draft JOIN distributors d ON d.id=draft.distributor_id
    LEFT JOIN warehouses w ON w.distributor_id=d.id AND w.id::text=draft.payload->>'warehouseId'
    LEFT JOIN suppliers s ON s.distributor_id=d.id AND s.id::text=draft.payload->>'supplierId'
    LEFT JOIN inventory_order_drafts o ON o.distributor_id=d.id AND o.id::text=draft.payload->>'orderId'
    LEFT JOIN LATERAL (
      SELECT sum((l.item->>'quantity')::numeric)::text AS units,
        sum((l.item->>'quantity')::numeric*(l.item->>'unitCost')::numeric)::text AS total,
        jsonb_agg((l.item-'medicineId')||jsonb_build_object('name',coalesce(m.name,'Unavailable medicine'),'sku',m.sku)
          ORDER BY l.ordinality) AS items
      FROM jsonb_array_elements(draft.payload->'items') WITH ORDINALITY l(item,ordinality)
      LEFT JOIN medicines m ON m.distributor_id=d.id AND m.id::text=l.item->>'medicineId'
    ) lines ON true
    WHERE d.code=${distributor} AND draft.discarded_at IS NULL AND draft.posted_at IS NULL
      AND (${id??null}::uuid IS NULL OR draft.id=${id??null}::uuid)
      AND (${q}='' OR strpos(lower(concat_ws(' ',draft.payload->>'reference',o.reference,s.name,w.name,
        draft.payload->>'vendorName',draft.payload->>'supplierReference')),lower(${q}))>0)
    ORDER BY draft.created_at DESC,draft.id DESC
  ` as {id:string;created_at:string;reference:string;warehouse:string|null;supplier:string|null;order_reference:string|null;order_id:string|null;
    mode:string;units:string;total:string;items:{name:string;sku:string|null;quantity:number;unitCost:string;lot:string;expiresOn:string|null;expiresTime:string|null}[]}[];
}
