import "server-only";
import { businessZone,type TimeRange } from "@/lib/business-period";
import { currentAccess,sellerScope } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import type { Batch, InventoryDocument, Layer, Movement, OrderTemplate, Warehouse } from "./ledger-types";

export async function readWarehouses() {
  const { sql, distributor } = developmentConnection();
  return await sql`
    SELECT w.id,w.name,w.code,w.location,w.active,md5(to_jsonb(w)::text) AS version,
           coalesce(p.physical,0)::text AS physical, coalesce(s.saleable,0)::text AS saleable,
           coalesce(u.legacy,0)::text AS legacy,coalesce(t.in_transit,0)::text AS in_transit
    FROM warehouses w JOIN distributors d ON d.id=w.distributor_id
    LEFT JOIN LATERAL (SELECT sum(quantity) physical FROM inventory_layer_balances WHERE distributor_id=d.id AND warehouse_id=w.id) p ON true
    LEFT JOIN LATERAL (SELECT sum(quantity) saleable FROM inventory_saleable_stock WHERE distributor_id=d.id AND warehouse_id=w.id) s ON true
    LEFT JOIN LATERAL (SELECT sum(available_quantity) legacy FROM medicine_warehouse_stock WHERE distributor_id=d.id AND warehouse_id=w.id) u ON true
    LEFT JOIN LATERAL (SELECT sum(-g.quantity_delta) in_transit FROM inventory_documents a JOIN inventory_ledger g ON (g.distributor_id,g.document_id)=(a.distributor_id,a.id)
        WHERE a.distributor_id=d.id AND a.destination_id=w.id AND a.kind='dispatch' AND NOT EXISTS(SELECT 1 FROM inventory_documents r WHERE r.dispatch_id=a.id)) t ON true
    WHERE d.code=${distributor} AND w.archived_at IS NULL ORDER BY w.name,w.id
  ` as Warehouse[];
}

export async function readBatches(id?: string,connection=developmentConnection(),warehouse?:string) {
  const { sql, distributor } = connection;
  return await sql`
    SELECT b.id, b.medicine_id, m.name AS medicine, m.sku, b.lot_number,b.expires_on::text,b.expires_time::text,b.expiry_cutoff::text,b.selling_price::text,
           coalesce(b.selling_price,m.selling_price)::text AS effective_price, b.warranty_price::text, b.held,b.notes,b.updated_at::text AS version,
           coalesce(p.physical,0)::text AS physical, coalesce(p.saleable,0)::text AS saleable, coalesce(t.in_transit,0)::text AS in_transit,
           ARRAY(SELECT DISTINCT name FROM unnest(coalesce(p.names,ARRAY[]::text[])||coalesce(t.names,ARRAY[]::text[])) AS x(name) ORDER BY name) AS warehouse_names,
           coalesce(c.received,0)::text AS received, c.cost_min::text, c.cost_max::text
    FROM inventory_batches b JOIN distributors d ON d.id=b.distributor_id
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    LEFT JOIN LATERAL (SELECT sum(s.quantity) AS physical,array_agg(DISTINCT w.name) FILTER(WHERE s.quantity>0) AS names,
             sum(s.quantity) FILTER (WHERE m.status='active' AND m.archived_at IS NULL AND NOT b.held AND b.expiry_cutoff > now() AND w.active) AS saleable
      FROM inventory_layer_balances s JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
      JOIN warehouses w ON (w.distributor_id,w.id)=(s.distributor_id,s.warehouse_id) WHERE l.distributor_id=d.id AND l.batch_id=b.id AND (${warehouse??null}::uuid IS NULL OR s.warehouse_id=${warehouse??null}::uuid)) p ON true
    LEFT JOIN LATERAL (SELECT sum(l.quantity_received) AS received,min(l.unit_cost) AS cost_min,max(l.unit_cost) AS cost_max
      FROM inventory_cost_layers l WHERE l.distributor_id=d.id AND l.batch_id=b.id) c ON true
    LEFT JOIN LATERAL (SELECT sum(-g.quantity_delta) AS in_transit,array_agg(DISTINCT w.name) AS names
      FROM inventory_documents a JOIN inventory_ledger g ON (g.distributor_id,g.document_id)=(a.distributor_id,a.id)
      JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
      JOIN warehouses w ON (w.distributor_id,w.id)=(a.distributor_id,a.destination_id)
      WHERE a.distributor_id=d.id AND a.kind='dispatch' AND l.batch_id=b.id AND (${warehouse??null}::uuid IS NULL OR a.destination_id=${warehouse??null}::uuid) AND NOT EXISTS(SELECT 1 FROM inventory_documents r WHERE r.dispatch_id=a.id)) t ON true
    WHERE d.code=${distributor} AND NOT b.unbatched AND (${id ?? null}::uuid IS NULL OR b.id=${id ?? null}::uuid)
    ORDER BY b.expiry_cutoff,m.name,b.lot_number
  ` as Batch[];
}

export async function readLayers(batchId?: string) {
  const { sql, distributor } = developmentConnection();
  return await sql`
    SELECT l.id,b.medicine_id,b.held,b.selling_price::text,
      (CASE WHEN b.unbatched THEN m.warranty_price ELSE b.warranty_price END)::text AS warranty_price,b.id AS batch_id,s.warehouse_id,w.name AS warehouse,m.name AS medicine,CASE WHEN b.unbatched THEN '' ELSE b.lot_number END AS lot,
           s.quantity::text,CASE WHEN l.cost_known THEN l.unit_cost::text END AS unit_cost,r.reference AS receipt_reference,r.id AS receipt_id,
           m.sku,o.reference AS origin_reference,o.id AS origin_id,o.kind AS origin_kind,coalesce(nullif(o.details->>'vendorName',''),supplier.name) AS origin_supplier
    FROM inventory_layer_balances s JOIN distributors d ON d.id=s.distributor_id
    JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
    JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    JOIN warehouses w ON (w.distributor_id,w.id)=(s.distributor_id,s.warehouse_id)
    JOIN inventory_documents r ON (r.distributor_id,r.id)=(l.distributor_id,l.receipt_id)
    JOIN inventory_cost_layers root ON (root.distributor_id,root.id)=(l.distributor_id,coalesce(l.source_layer_id,l.id))
    JOIN inventory_documents o ON (o.distributor_id,o.id)=(root.distributor_id,root.receipt_id)
    LEFT JOIN suppliers supplier ON supplier.distributor_id=o.distributor_id AND supplier.id::text=o.details->>'supplierId'
    WHERE d.code=${distributor} AND (${batchId ?? null}::uuid IS NULL OR b.id=${batchId ?? null}::uuid)
    ORDER BY m.name,b.expires_on,r.posted_at,l.id
  ` as Layer[];
}

export async function readInventoryDocuments(kind?: string, id?: string, offset = 0, filters?: { query?: string; status?: string; history?:boolean; limit?:number; seller?:string; ids?:string[]; range?:TimeRange; pricing?:import("./pricing-tier").PricingTier }) {
  const { sql, distributor } = developmentConnection();
  const scope=kind==="sale"?await sellerScope():null;
  const viewer=kind==="sale"?(await currentAccess())?.user.id:null;
  const seller=scope??filters?.seller??null;
  return await sql`
    SELECT a.id,a.kind,w.name AS warehouse,v.name AS destination,coalesce(nullif(a.details->>'vendorName',''),supplier.name) AS supplier,nullif(a.details->>'customer','') AS customer,
      a.details->>'customerId' AS customer_id,CASE WHEN a.kind='sale' THEN a.details->>'walkInNote' END AS walk_in_note,
      CASE WHEN a.kind='sale' THEN coalesce(a.operator_name,number.sales_snapshot->>'issuer',operator.name,'Unassigned')
        ||CASE WHEN a.operator_user_id=${viewer} AND ${scope}::text IS NULL THEN ' (You)' ELSE '' END END AS seller_name,
      (SELECT sum((l->>'unitPrice')::numeric*(l->>'quantity')::numeric)::text FROM jsonb_array_elements(CASE WHEN a.kind='sale' AND jsonb_typeof(a.result->'lines')='array' THEN a.result->'lines' ELSE '[]'::jsonb END) l) AS subtotal,
      movement.units::text,returned.units::text AS units_returned,(movement.units-returned.units)::text AS net_units,
      a.kind='dispatch' AND NOT EXISTS(SELECT 1 FROM inventory_documents r WHERE r.dispatch_id=a.id) AS outstanding,a.result->>'groupCode' AS group_code, (SELECT r.kind FROM inventory_documents r WHERE r.dispatch_id=a.id) AS completion,
      a.currency,coalesce(number.invoice_number,a.reference) AS reference,number.appearance::text AS invoice_appearance,number.archived_at::text,number.archive_reason,
      ((a.result->>'total')::numeric-CASE WHEN reversal.sale_id IS NOT NULL THEN 0 ELSE account.total END)::text AS credited_total,
      (a.result->'lines')::text AS sale_lines,a.details->>'taxRate' AS tax_rate,a.result->>'pricingTier' AS pricing_tier,reversal.reason AS reversal_reason,CASE WHEN revision.old_sale_id IS NOT NULL THEN '0' ELSE coalesce(reversal.refunded_amount,account.refunded)::text END AS refunded_amount,reversal.method AS refund_method,
      a.details->>'reason' AS reason,a.details->>'receivedOn' AS received_on,a.details->>'supplierReference' AS supplier_reference,
      a.details->>'mode' AS receipt_mode,a.details->>'orderId' AS order_id,
      a.kind='receipt' AND EXISTS (SELECT 1 FROM purchase_returns pr
        WHERE pr.distributor_id=a.distributor_id AND pr.purchase_id=a.id AND pr.revoked) AS receipt_revoked,a.posted_at::text,a.result->>'net' AS net,
      a.result->>'cost' AS cost,a.result->>'profit' AS profit,a.result->>'total' AS total,account.paid::text AS paid,(CASE WHEN reversal.sale_id IS NULL THEN account.total-account.paid ELSE 0 END)::text AS balance,
      status.label AS payment_status,revision.replacement_id::text AS replacement_id,prior.old_sale_id::text AS revised_from,fulfillment.status AS shipment_status,
      a.details->>'customerGroup' AS customer_group,a.details->>'customerKind' AS customer_kind,a.details->>'change' AS change,
      a.result->>'tax' AS tax,a.details->>'payment' AS payment
    FROM inventory_documents a JOIN distributors d ON d.id=a.distributor_id
    JOIN warehouses w ON (w.distributor_id,w.id)=(a.distributor_id,a.warehouse_id)
    LEFT JOIN warehouses v ON (v.distributor_id,v.id)=(a.distributor_id,a.destination_id)
    LEFT JOIN pos_adjusted_accounts account ON (account.distributor_id,account.id)=(a.distributor_id,a.id)
    LEFT JOIN sale_invoice_numbers number ON number.sale_id=a.id
    LEFT JOIN pharmadev_auth_user operator ON operator.id=a.operator_user_id
    LEFT JOIN sale_reversals reversal ON reversal.sale_id=a.id
    LEFT JOIN sale_revisions revision ON revision.old_sale_id=a.id
    LEFT JOIN sale_revisions prior ON prior.replacement_id=a.id
    LEFT JOIN sale_fulfillment_status fulfillment ON fulfillment.sale_id=a.id
    CROSS JOIN LATERAL (SELECT coalesce(sum(-g.quantity_delta),0) AS units FROM inventory_ledger g
      WHERE (g.distributor_id,g.document_id)=(a.distributor_id,a.id)) movement
    CROSS JOIN LATERAL (SELECT CASE WHEN reversal.sale_id IS NOT NULL AND revision.old_sale_id IS NULL THEN movement.units
      ELSE coalesce((SELECT sum(l.quantity) FROM pos_item_refunds r JOIN pos_item_refund_lines l ON l.refund_id=r.id
        WHERE r.distributor_id=a.distributor_id AND r.sale_id=a.id),0) END AS units) returned
    CROSS JOIN LATERAL (SELECT CASE WHEN revision.old_sale_id IS NOT NULL THEN 'Revised' WHEN reversal.sale_id IS NOT NULL OR account.fully_returned THEN 'Refunded' WHEN account.refunds>0 THEN 'Partially refunded' WHEN account.paid>=account.total THEN 'Paid'
      WHEN account.paid>0 THEN 'Partial' WHEN account.id IS NOT NULL THEN 'Unpaid' END AS label) status
    LEFT JOIN suppliers supplier ON supplier.distributor_id=a.distributor_id AND supplier.id=(a.details->>'supplierId')::uuid
    WHERE d.code=${distributor} AND (${kind ?? null}::text IS NULL OR a.kind=${kind ?? null})
      AND (${id ?? null}::uuid IS NULL OR a.id=${id ?? null}::uuid)
      AND (${seller}::text IS NULL OR a.operator_user_id=${seller})
      AND (${filters?.pricing??null}::text IS NULL OR coalesce(a.result->>'pricingTier','regular')=${filters?.pricing??null})
      AND (${filters?.ids??null}::uuid[] IS NULL OR a.id=ANY(${filters?.ids??null}::uuid[]))
      AND (${filters?.range?.from??null}::date IS NULL OR a.posted_at >= (${filters?.range?.from??null}::date::timestamp AT TIME ZONE ${businessZone}))
      AND (${filters?.range?.to??null}::date IS NULL OR a.posted_at < ((${filters?.range?.to??null}::date+1)::timestamp AT TIME ZONE ${businessZone}))
      AND (number.archived_at IS NULL OR ${!!filters?.history} OR ${id ?? null}::uuid IS NOT NULL)
      AND (${filters?.status ?? ""}='' OR status.label=${filters?.status ?? ""})
      AND (${filters?.query ?? ""}='' OR strpos(lower(concat_ws(' ',number.invoice_number,a.reference,a.details->>'customer',supplier.name,a.details->>'vendorName',a.details->>'supplierReference',w.name,w.code,a.operator_name,number.sales_snapshot->>'issuer',operator.name)),lower(${filters?.query ?? ""}))>0)
    ORDER BY a.posted_at DESC,a.id DESC LIMIT ${filters?.limit??51} OFFSET ${offset}
  ` as InventoryDocument[];
}

export async function readAdjustmentCount(documentId: string) {
  const { sql, distributor } = developmentConnection();
  const [row] = await sql`
    SELECT a.details->>'expectedQuantity' AS recorded, a.details->>'countedQuantity' AS counted,
      receipt.id AS receipt_id, receipt.reference
    FROM inventory_documents a JOIN distributors d ON d.id = a.distributor_id
    JOIN inventory_cost_layers layer ON layer.distributor_id = d.id AND layer.id::text = a.details->>'layerId'
    JOIN inventory_cost_layers origin
      ON (origin.distributor_id, origin.id) = (layer.distributor_id, coalesce(layer.source_layer_id, layer.id))
    JOIN inventory_documents receipt ON (receipt.distributor_id, receipt.id) = (origin.distributor_id, origin.receipt_id)
    WHERE d.code = ${distributor} AND a.id = ${documentId} AND a.kind = 'adjustment'
      AND a.details ? 'countedQuantity'
  `;
  return row as { recorded: string; counted: string; receipt_id: string; reference: string } | undefined;
}

export async function readMovements(target: { batch?: string; document?: string; warehouse?: string }, offset = 0) {
  const { sql, distributor } = developmentConnection();
  return await sql`
    SELECT g.id::text,g.layer_id,g.document_id,a.kind,w.name AS warehouse,v.name AS destination,m.name AS medicine,m.sku,t.name AS medicine_type,CASE WHEN b.unbatched THEN '' ELSE b.lot_number END AS lot,
           CASE WHEN NOT b.unbatched AND isfinite(b.expires_on) THEN b.expires_on::text END AS expiry,
           g.quantity_delta AS delta,CASE WHEN l.cost_known THEN l.unit_cost::text END AS unit_cost,g.unit_selling_price::text AS unit_price,g.revenue::text,
           a.currency,coalesce(number.invoice_number,a.reference) AS reference,a.posted_at::text,a.result->>'groupCode' AS group_code
    FROM inventory_ledger g JOIN distributors d ON d.id=g.distributor_id
    JOIN inventory_documents a ON (a.distributor_id,a.id)=(g.distributor_id,g.document_id)
    LEFT JOIN sale_invoice_numbers number ON number.sale_id=a.id
    LEFT JOIN pharmadev_auth_user operator ON operator.id=a.operator_user_id
    JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
    JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    LEFT JOIN medicine_types t ON t.code=m.medicine_type_code
    JOIN warehouses w ON (w.distributor_id,w.id)=(g.distributor_id,g.warehouse_id)
    LEFT JOIN warehouses v ON (v.distributor_id,v.id)=(a.distributor_id,a.destination_id)
    WHERE d.code=${distributor}
      AND (${target.batch ?? null}::uuid IS NULL OR b.id=${target.batch ?? null}::uuid)
      AND (${target.document ?? null}::uuid IS NULL OR a.id=${target.document ?? null}::uuid)
      AND (${target.warehouse ?? null}::uuid IS NULL OR g.warehouse_id=${target.warehouse ?? null}::uuid)
    ORDER BY g.id DESC LIMIT 51 OFFSET ${offset}
  ` as Movement[];
}

export async function readTemplates(kind: "template" | "group" = "template") {
  const { sql, distributor } = developmentConnection();
  const rows = await sql`SELECT t.id,t.name,t.group_code,t.updated_at::text AS version,t.items::text AS items
    FROM inventory_order_templates t JOIN distributors d ON d.id=t.distributor_id WHERE d.code=${distributor} AND t.kind=${kind} AND t.archived_at IS NULL ORDER BY t.name`;
  return rows.map(({ items, ...r }) => ({ ...r, items: JSON.parse(items) })) as OrderTemplate[];
}

export async function readWarehouseSales(warehouse: string) {
  const { sql, distributor } = developmentConnection();
  return await sql`
    SELECT e.currency,count(*) FILTER(WHERE a.kind='sale')::int AS sales,
      sum(e.net)::text AS net, sum(e.tax)::text AS tax, sum(e.net+e.tax)::text AS billed,
      CASE WHEN count(e.cost)=count(*) THEN sum(e.cost)::text END AS cost,
      CASE WHEN count(e.cost)=count(*) THEN sum(e.net-e.cost)::text END AS profit
    FROM detailed_sales_report e JOIN distributors d ON d.id=e.distributor_id
    JOIN inventory_documents a ON (a.distributor_id,a.id)=(e.distributor_id,e.document_id)
    WHERE d.code=${distributor} AND a.warehouse_id=${warehouse}
    GROUP BY e.currency ORDER BY e.currency
  ` as { currency:string;sales:number;net:string;tax:string;billed:string;cost:string|null;profit:string|null }[];
}

export async function readWarehouseStockValue(warehouse: string) {
  const { sql, distributor } = developmentConnection();
  const [value]=await sql`
    SELECT coalesce(sum(s.quantity*l.unit_cost) FILTER(WHERE l.cost_known),0)::text AS on_hand,
      coalesce(sum(s.quantity*l.unit_cost) FILTER(WHERE l.cost_known AND flags.saleable),0)::text AS available,
      coalesce(sum(s.quantity) FILTER(WHERE NOT l.cost_known),0)::text AS unknown_on_hand,
      coalesce(sum(s.quantity) FILTER(WHERE NOT l.cost_known AND flags.saleable),0)::text AS unknown_available
    FROM inventory_layer_balances s JOIN distributors d ON d.id=s.distributor_id
    JOIN warehouses w ON (w.distributor_id,w.id)=(s.distributor_id,s.warehouse_id)
    JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
    JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    CROSS JOIN LATERAL (SELECT w.active AND m.status='active' AND m.archived_at IS NULL
      AND NOT b.held AND b.expiry_cutoff>now() AS saleable) flags
    WHERE d.code=${distributor} AND s.warehouse_id=${warehouse} AND s.quantity>0
  `;
  return value as {on_hand:string;available:string;unknown_on_hand:string;unknown_available:string};
}

export async function readPurchaseDrafts(id?: string) {
  const {sql,distributor}=developmentConnection();
  const rows=await sql`SELECT o.id,o.group_code,o.group_name,coalesce(o.currency,d.currency) AS currency,o.supplier_id,s.name AS supplier,o.reference,o.items::text,coalesce(o.ordered_on,(o.created_at AT TIME ZONE 'Asia/Karachi')::date)::text AS ordered_on,o.created_at::text,o.updated_at::text AS version,o.closed_at::text,o.close_action, received.quantities::text AS received,
      deliveries.receipt_count,deliveries.active_receipt_count,deliveries.paid_total,deliveries.payable,deliveries.receipts
    FROM inventory_order_drafts o JOIN distributors d ON d.id=o.distributor_id
    JOIN suppliers s ON (s.distributor_id,s.id)=(o.distributor_id,o.supplier_id)
    LEFT JOIN LATERAL (
      SELECT jsonb_object_agg(q.medicine_id,q.quantity) AS quantities FROM purchase_order_received_units q
      WHERE q.distributor_id=o.distributor_id AND q.order_id=o.id
    ) received ON true
    LEFT JOIN LATERAL (
      SELECT count(*)::int AS receipt_count,count(*) FILTER(WHERE NOT a.revoked AND (a.total<>a.credit OR a.total=0))::int AS active_receipt_count,
        coalesce(sum(a.paid) FILTER(WHERE NOT a.revoked AND (a.total<>a.credit OR a.total=0)),0)::text AS paid_total,
        coalesce(sum(greatest(0,a.total-a.credit-a.paid+a.refund_due)),0)::text AS payable,
        coalesce(jsonb_agg(jsonb_build_object('id',a.id,'reference',a.reference) ORDER BY a.posted_at,a.id),'[]') AS receipts
      FROM purchase_accounts a WHERE a.distributor_id=o.distributor_id AND a.details->>'orderId'=o.id::text
    ) deliveries ON true
    WHERE d.code=${distributor} AND (${id??null}::uuid IS NULL OR o.id=${id??null}::uuid) ORDER BY o.created_at DESC`;
  return rows.map(({items,received,...row})=>{
    const ordered=JSON.parse(items) as import("./ledger-types").TemplateItem[];
    const prior=received ? JSON.parse(received) as Record<string,number> : {};
    const outstanding=ordered.map(item=>({...item,quantity:Math.max(0,item.quantity-Math.max(0,prior[item.medicineId]??0))})).filter(item=>item.quantity>0);
    return {...row,items:ordered,remaining:row.close_action==="close"?[]:outstanding,
      cancelled:row.close_action==="close"?outstanding:[]};
  }) as import("./ledger-types").PurchaseDraft[];
}

export async function readDashboardLedger() {
  const {sql,distributor}=developmentConnection();
  const [totals]=await sql`SELECT
      coalesce(sum((a.result->>'net')::numeric) FILTER(WHERE a.kind IN ('sale','sale_reversal')
        AND a.posted_at>=date_trunc('month',now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi'
        AND a.posted_at<((now() AT TIME ZONE 'Asia/Karachi')::date+1)::timestamp AT TIME ZONE 'Asia/Karachi'),0)::text AS revenue,
      CASE WHEN count(a.result->>'profit') FILTER(WHERE a.kind IN ('sale','sale_reversal'))=count(*) FILTER(WHERE a.kind IN ('sale','sale_reversal')) THEN coalesce(sum((a.result->>'profit')::numeric) FILTER(WHERE a.kind IN ('sale','sale_reversal')),0)::text END AS profit,
      coalesce(sum((a.result->>'net')::numeric) FILTER(WHERE a.kind IN ('sale','sale_reversal') AND (a.posted_at AT TIME ZONE 'Asia/Karachi')::date=(now() AT TIME ZONE 'Asia/Karachi')::date),0)::text AS today,
      (SELECT coalesce(sum(e.purchases),0)::text FROM operations_report_entries e
        WHERE e.distributor_id=d.id AND e.report='purchases') AS purchases,
      (SELECT coalesce(sum(greatest(0,p.total-p.paid)),0)::text FROM pos_adjusted_accounts p
        WHERE p.distributor_id=d.id AND NOT EXISTS (SELECT 1 FROM sale_reversals r
          WHERE r.distributor_id=p.distributor_id AND r.sale_id=p.id)) AS customer_receivables,
      (SELECT coalesce(sum(greatest(0,p.refund_due-p.refunded)),0)::text FROM purchase_accounts p WHERE p.distributor_id=d.id) AS supplier_refunds_due,
      (SELECT coalesce(sum(p.paid-p.refunded),0)::text FROM purchase_accounts p WHERE p.distributor_id=d.id) AS supplier_payments,
      (SELECT coalesce(sum(greatest(0,p.total-p.credit-p.paid+p.refund_due)),0)::text FROM purchase_accounts p
        WHERE p.distributor_id=d.id AND NOT p.revoked) AS pending_purchase_payments
      FROM distributors d LEFT JOIN inventory_documents a ON a.distributor_id=d.id WHERE d.code=${distributor} GROUP BY d.id`;
  return {totals:totals as {revenue:string;profit:string|null;today:string;purchases:string;supplier_payments:string;supplier_refunds_due:string;pending_purchase_payments:string;customer_receivables:string}};
}

export async function readWarehouseMedicines(warehouse:string) {
  const {sql,distributor}=developmentConnection();
  return await sql`
    SELECT m.id,m.name,m.sku,u.name AS unit,sum(s.quantity)::text AS physical,
      coalesce(max(a.quantity),0)::text AS available
    FROM inventory_layer_balances s JOIN distributors d ON d.id=s.distributor_id
    JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(s.distributor_id,s.layer_id)
    JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
    JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
    JOIN medicine_units u ON (u.distributor_id,u.id)=(m.distributor_id,m.base_unit_id)
    LEFT JOIN inventory_saleable_stock a ON (a.distributor_id,a.warehouse_id,a.medicine_id)=(s.distributor_id,s.warehouse_id,m.id)
    WHERE d.code=${distributor} AND s.warehouse_id=${warehouse}
    GROUP BY m.id,m.name,m.sku,u.name HAVING sum(s.quantity)>0 ORDER BY m.name
  ` as {id:string;name:string;sku:string;unit:string;physical:string;available:string}[];
}

export async function readWarehouseArrivals(warehouse:string,offset:number) {
  const {sql,distributor}=developmentConnection();
  return await sql`
    SELECT r.id,r.posted_at::text,r.result->>'groupCode' AS group_code,a.reference,w.name AS source,
      (SELECT jsonb_agg(jsonb_build_object('medicine',q.medicine,'units',q.quantity) ORDER BY q.medicine)
       FROM (
          SELECT m.id,m.name AS medicine,sum(g.quantity_delta)::text AS quantity FROM inventory_ledger g
          JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
          JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
          JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
          WHERE (g.distributor_id,g.document_id)=(r.distributor_id,r.id) GROUP BY m.id,m.name
       ) q)::text AS items
    FROM inventory_documents r JOIN distributors d ON d.id=r.distributor_id
    JOIN inventory_documents a ON (a.distributor_id,a.id)=(r.distributor_id,r.dispatch_id)
    JOIN warehouses w ON (w.distributor_id,w.id)=(a.distributor_id,a.warehouse_id)
    WHERE d.code=${distributor} AND r.warehouse_id=${warehouse} AND r.kind='transfer_receipt'
    ORDER BY r.posted_at DESC,r.id DESC LIMIT 51 OFFSET ${offset}
  ` as {id:string;posted_at:string;group_code:string|null;reference:string;source:string;items:string}[];
}

export async function readReconciliation() {
  const { sql, distributor } = developmentConnection();
  return await sql`
    WITH balances AS (
      SELECT l.id,m.name AS medicine,b.lot_number,l.quantity_received,
        coalesce(sum(g.quantity_delta) FILTER (WHERE a.id<>l.receipt_id
          AND a.kind NOT IN ('sale','sale_reversal','dispatch','transfer_receipt','transfer_return')),0) AS adjusted,
        coalesce(sum(-g.quantity_delta) FILTER (WHERE a.kind IN ('sale','sale_reversal')),0) AS sold,
        coalesce(sum(g.quantity_delta),0) AS on_hand,
        coalesce(sum(-g.quantity_delta) FILTER (WHERE a.kind='dispatch' AND NOT EXISTS (
          SELECT 1 FROM inventory_documents r WHERE r.distributor_id=d.id AND r.dispatch_id=a.id)),0) AS in_transit
      FROM distributors d JOIN inventory_cost_layers l ON l.distributor_id=d.id
      JOIN inventory_batches b ON (b.distributor_id,b.id)=(d.id,l.batch_id)
      JOIN medicines m ON (m.distributor_id,m.id)=(d.id,b.medicine_id)
      LEFT JOIN inventory_ledger g ON (g.distributor_id,g.layer_id)=(d.id,l.id)
      LEFT JOIN inventory_documents a ON (a.distributor_id,a.id)=(d.id,g.document_id)
      WHERE d.code=${distributor} GROUP BY d.id,l.id,m.name,b.lot_number
    )
    SELECT medicine,lot_number,quantity_received,adjusted::text,sold::text,on_hand::text,in_transit::text,
      (quantity_received+adjusted-sold-on_hand-in_transit)::text AS difference
    FROM balances ORDER BY medicine,lot_number,id
  ` as { medicine:string;lot_number:string;quantity_received:number;adjusted:string;sold:string;on_hand:string;in_transit:string;difference:string }[];
}

export async function readWholeLotRelocations() {
  const {sql,distributor}=developmentConnection();
  return await sql`
    SELECT doc.id,doc.reference,doc.posted_at::text,source.name AS source,dest.name AS destination,
      lot.lot_number,medicine.name AS medicine,units.quantity::text
    FROM inventory_documents doc JOIN distributors d ON d.id=doc.distributor_id
    JOIN warehouses source ON (source.distributor_id,source.id)=(doc.distributor_id,doc.warehouse_id)
    JOIN warehouses dest ON (dest.distributor_id,dest.id)=(doc.distributor_id,doc.destination_id)
    JOIN inventory_batches lot ON lot.distributor_id=doc.distributor_id AND lot.id=(doc.details->>'sourceLot')::uuid
    JOIN medicines medicine ON (medicine.distributor_id,medicine.id)=(lot.distributor_id,lot.medicine_id)
    CROSS JOIN LATERAL (SELECT sum(-g.quantity_delta) AS quantity FROM inventory_ledger g
      WHERE (g.distributor_id,g.document_id)=(doc.distributor_id,doc.id) AND g.quantity_delta<0) units
    WHERE d.code=${distributor} AND doc.kind='lot_movement' AND doc.details->>'operation'='warehouse'
    ORDER BY doc.posted_at DESC,doc.id DESC LIMIT 20
  ` as {id:string;reference:string;posted_at:string;source:string;destination:string;lot_number:string;medicine:string;quantity:string}[];
}
