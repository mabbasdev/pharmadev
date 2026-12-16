import "server-only";
import { businessZone,type TimeRange } from "@/lib/business-period";
import { currentAccess,sellerScope } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { readPurchaseReturns } from "@/lib/inventory/purchases";
import { saleColumns, type SaleColumn } from "@/lib/inventory/invoices";
import { shipmentLabels } from "./sales-columns";
import { formatDateTime } from "@/lib/utils";

export const purchaseReturnColumns=["Return","Purchase","Supplier","Date","Reason","Currency","Credit","Refund received","Refund outstanding","Status"];
export const salesReturnColumns=["Return","Invoice","Customer","Seller","Processed by","Date","Reason","Units sold","Units returned","Net units","Currency","Credit","Payout","Status"];
export const allSalesColumns=["Invoice",...Object.values(saleColumns)];
export type ReviewKind="purchase-returns"|"sales-returns"|"sales";
export type ReviewRow={
  id:string;
  href:string;
  customerId?:string|null;
  reason?:string;
  outstanding?:boolean;
  cells:(string|number|null)[];
};

export async function readReviewRows(kind:ReviewKind,{q="",status="",sale,id,offset=0,limit=51,seller,ids,range,pricing,history=false}:{
  q?:string;status?:string;sale?:string;id?:string;offset?:number;limit?:number;seller?:string;ids?:string[];history?:boolean;range?:TimeRange;pricing?:import("@/lib/inventory/pricing-tier").PricingTier;
}):Promise<ReviewRow[]>{
  if(kind==="purchase-returns"){
    const rows=await readPurchaseReturns(id??null,null,q,offset,status,limit);
    return rows.map(r=>({id:r.id,href:`/purchases/returns/${r.id}`,reason:r.reason,outstanding:Number(r.balance)>0,
      cells:[r.reference,r.purchase_reference,r.supplier,formatDateTime(r.posted_at,businessZone),r.reason,r.currency,Number(r.amount),Number(r.paid),Number(r.balance),r.status]}));
  }
  if(kind==="sales"){
    const rows=await readInventoryDocuments("sale",id,offset,{query:q,status,limit,seller,ids,history,range,pricing});
    return rows.map(r=>({id:r.id,href:`/sales/all/${r.id}`,customerId:r.customer_id,
      cells:[r.reference,...(Object.keys(saleColumns) as SaleColumn[]).map(key=>{
        if(key==="posted_at")return formatDateTime(r.posted_at,businessZone);
        if(key==="customer")return r.customer||"Walk-in";
        if(key==="regular_pricing")return r.pricing_tier==="warranty"?null:"Regular pricing";
        if(key==="warranty_pricing")return r.pricing_tier==="warranty"?"Warranty pricing":null;
        if(key==="shipment_status")return shipmentLabels[r.shipment_status as keyof typeof shipmentLabels]??null;
        if(key==="net")return Number(r.subtotal??r.net??0);
        return ["tax","paid","total","balance","units","units_returned","net_units"].includes(key)?Number(r[key]??0):r[key]??null;
      })]}));
  }
  const scope=await sellerScope(),viewer=scope?null:(await currentAccess())?.user.id??null;
  const selected=scope??seller??null;
  const {sql,distributor}=developmentConnection();
  const rows=await sql`
    WITH returns AS (
      SELECT r.id,r.distributor_id,r.sale_id,r.reference,r.reason,g.posted_at,g.currency,r.net+r.tax AS credit,r.payout,g.operator_user_id AS actor,r.issued_by,
        coalesce((SELECT sum(l.quantity) FROM pos_item_refund_lines l WHERE l.refund_id=r.id),0) AS returned,'Item refund' AS status
      FROM pos_item_refunds r JOIN inventory_documents g ON g.id=r.id
      UNION ALL
      SELECT r.document_id,r.distributor_id,r.sale_id,g.reference,r.reason,g.posted_at,g.currency,
        coalesce((s.result->>'total')::numeric,0),r.refunded_amount,g.operator_user_id,g.operator_name,NULL,'Sale reversal'
      FROM sale_reversals r JOIN inventory_documents g ON g.id=r.document_id JOIN inventory_documents s ON s.id=r.sale_id
      WHERE NOT EXISTS(SELECT 1 FROM sale_revisions v WHERE v.old_sale_id=r.sale_id)
    ), quantities AS (
      SELECT r.*,n.invoice_number,s.details->>'customer' AS customer,s.details->>'customerId' AS customer_id,
        coalesce(s.operator_name,n.sales_snapshot->>'issuer',seller_user.name,'Unassigned')
          ||CASE WHEN s.operator_user_id=${viewer} THEN ' (You)' ELSE '' END AS seller_name,
        coalesce(r.issued_by,actor.name,'—')||CASE WHEN r.actor=${viewer} THEN ' (You)' ELSE '' END AS processed_by,
        coalesce((SELECT sum(-l.quantity_delta) FROM inventory_ledger l WHERE l.distributor_id=r.distributor_id AND l.document_id=r.sale_id),0) AS sold
      FROM returns r JOIN distributors d ON d.id=r.distributor_id JOIN inventory_documents s ON s.id=r.sale_id
      JOIN sale_invoice_numbers n ON n.sale_id=r.sale_id
      LEFT JOIN pharmadev_auth_user seller_user ON seller_user.id=s.operator_user_id
      LEFT JOIN pharmadev_auth_user actor ON actor.id=r.actor
      WHERE d.code=${distributor} AND (${selected}::text IS NULL OR s.operator_user_id=${selected}) AND (${sale??null}::uuid IS NULL OR r.sale_id=${sale??null}::uuid)
    ), history AS (
      SELECT q.*,sum(coalesce(returned,sold)) OVER(PARTITION BY sale_id ORDER BY posted_at,id) AS returned_to_date FROM quantities q
    )
    SELECT id,sale_id,reference,invoice_number,customer,customer_id,seller_name,processed_by,posted_at::text,reason,sold::int,
      coalesce(returned,sold)::int AS returned,greatest(0,sold-returned_to_date)::int AS net_units,currency,credit::text,payout::text,status
    FROM history
    WHERE (${id??null}::uuid IS NULL OR id=${id??null}::uuid)
      AND (${range?.from??null}::date IS NULL OR posted_at >= (${range?.from??null}::date::timestamp AT TIME ZONE ${businessZone}))
      AND (${range?.to??null}::date IS NULL OR posted_at < ((${range?.to??null}::date+1)::timestamp AT TIME ZONE ${businessZone}))
      AND (${q}='' OR strpos(lower(concat_ws(' ',reference,invoice_number,customer,seller_name,processed_by,reason)),lower(${q}))>0)
      AND (${status}='' OR status=${status})
    ORDER BY posted_at DESC,id DESC LIMIT ${limit} OFFSET ${offset}`;
  return rows.map(r=>({id:r.id,customerId:r.customer_id,href:r.status==="Item refund"?`/sales/returns/${r.id}`:`/sales/all/${r.sale_id}`,
    cells:[r.reference,r.invoice_number,r.customer||"Walk-in",r.seller_name,r.processed_by,formatDateTime(r.posted_at,businessZone),r.reason,r.sold,r.returned,r.net_units,r.currency,Number(r.credit),Number(r.payout),r.status]}));
}

export function reviewColumns(kind:ReviewKind){
  return kind==="sales"?allSalesColumns:kind==="purchase-returns"?purchaseReturnColumns:salesReturnColumns;
}
