import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { readPurchaseReturns } from "@/lib/inventory/purchases";
import { saleColumns, type SaleColumn } from "@/lib/inventory/invoices";
import { shipmentLabels } from "./sales-columns";
import { formatDateTime } from "@/lib/utils";

export const purchaseReturnColumns=["Return","Purchase","Supplier","Date","Reason","Currency","Credit","Refund received","Refund outstanding","Status"];
export const salesReturnColumns=["Return","Invoice","Customer","Date","Reason","Units sold","Units returned","Net units","Currency","Credit","Payout","Status"];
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

export async function readReviewRows(kind:ReviewKind,{q="",status="",sale,id,offset=0,limit=51}:{
  q?:string;status?:string;sale?:string;id?:string;offset?:number;limit?:number;
}):Promise<ReviewRow[]>{
  if(kind==="purchase-returns"){
    const rows=await readPurchaseReturns(id??null,null,q,offset,status,limit);
    return rows.map(r=>({id:r.id,href:`/purchases/returns/${r.id}`,reason:r.reason,outstanding:Number(r.balance)>0,
      cells:[r.reference,r.purchase_reference,r.supplier,formatDateTime(r.posted_at),r.reason,r.currency,Number(r.amount),Number(r.paid),Number(r.balance),r.status]}));
  }
  if(kind==="sales"){
    const rows=await readInventoryDocuments("sale",undefined,offset,{query:q,status,limit});
    return rows.map(r=>({id:r.id,href:`/sales/all/${r.id}`,customerId:r.customer_id,
      cells:[r.reference,...(Object.keys(saleColumns) as SaleColumn[]).map(key=>{
        if(key==="posted_at")return formatDateTime(r.posted_at);
        if(key==="customer")return r.customer||"Walk-in";
        if(key==="shipment_status")return shipmentLabels[r.shipment_status as keyof typeof shipmentLabels]??null;
        if(key==="net")return Number(r.subtotal??r.net??0);
        return ["tax","paid","total","balance","units","units_returned","net_units"].includes(key)?Number(r[key]??0):r[key]??null;
      })]}));
  }
  const {sql,distributor}=developmentConnection();
  const rows=await sql`
    WITH returns AS (
      SELECT r.id,r.distributor_id,r.sale_id,r.reference,r.reason,g.posted_at,g.currency,r.net+r.tax AS credit,r.payout,
        coalesce((SELECT sum(l.quantity) FROM pos_item_refund_lines l WHERE l.refund_id=r.id),0) AS returned,'Item refund' AS status
      FROM pos_item_refunds r JOIN inventory_documents g ON g.id=r.id
      UNION ALL
      SELECT r.document_id,r.distributor_id,r.sale_id,g.reference,r.reason,g.posted_at,g.currency,
        coalesce((s.result->>'total')::numeric,0),r.refunded_amount,NULL,'Sale reversal'
      FROM sale_reversals r JOIN inventory_documents g ON g.id=r.document_id JOIN inventory_documents s ON s.id=r.sale_id
      WHERE NOT EXISTS(SELECT 1 FROM sale_revisions v WHERE v.old_sale_id=r.sale_id)
    ), quantities AS (
      SELECT r.*,n.invoice_number,s.details->>'customer' AS customer,s.details->>'customerId' AS customer_id,
        coalesce((SELECT sum(-l.quantity_delta) FROM inventory_ledger l WHERE l.distributor_id=r.distributor_id AND l.document_id=r.sale_id),0) AS sold
      FROM returns r JOIN distributors d ON d.id=r.distributor_id JOIN inventory_documents s ON s.id=r.sale_id
      JOIN sale_invoice_numbers n ON n.sale_id=r.sale_id
      WHERE d.code=${distributor} AND (${sale??null}::uuid IS NULL OR r.sale_id=${sale??null}::uuid)
    ), history AS (
      SELECT q.*,sum(coalesce(returned,sold)) OVER(PARTITION BY sale_id ORDER BY posted_at,id) AS returned_to_date FROM quantities q
    )
    SELECT id,sale_id,reference,invoice_number,customer,customer_id,posted_at::text,reason,sold::int,
      coalesce(returned,sold)::int AS returned,greatest(0,sold-returned_to_date)::int AS net_units,currency,credit::text,payout::text,status
    FROM history
    WHERE (${id??null}::uuid IS NULL OR id=${id??null}::uuid)
      AND (${q}='' OR strpos(lower(concat_ws(' ',reference,invoice_number,customer,reason)),lower(${q}))>0)
      AND (${status}='' OR status=${status})
    ORDER BY posted_at DESC,id DESC LIMIT ${limit} OFFSET ${offset}`;
  return rows.map(r=>({id:r.id,customerId:r.customer_id,href:r.status==="Item refund"?`/sales/returns/${r.id}`:`/sales/all/${r.sale_id}`,
    cells:[r.reference,r.invoice_number,r.customer||"Walk-in",formatDateTime(r.posted_at),r.reason,r.sold,r.returned,r.net_units,r.currency,Number(r.credit),Number(r.payout),r.status]}));
}

export function reviewColumns(kind:ReviewKind){
  return kind==="sales"?allSalesColumns:kind==="purchase-returns"?purchaseReturnColumns:salesReturnColumns;
}
