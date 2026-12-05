import "server-only";
import { developmentConnection } from "@/lib/db/development";

type Receipt = {
  id:string; reference:string; date:string; warehouse:string; warehouse_code:string;
  supplier:string; source:string; unit_cost:string; units:string; returned:string;
  gross:string; credit:string; net:string;
};
type Stock = {
  id:string; receipt_id:string; receipt_reference:string; source:string; supplier:string;
  warehouse_id:string; warehouse:string; warehouse_code:string; lot:string|null; batch_id:string;
  quantity:string; saleable:string; unit_cost:string|null; value:string|null;
};
type Supply = {
  receipts:Receipt[]; stock:Stock[];
  purchased:string; returned:string; gross:string; credit:string; net:string;
  on_hand:string; saleable:string; on_hand_cost:string|null; saleable_cost:string|null; unknown_quantity:string;
  legacy_quantity:string;
};

export async function readMedicineSupply(id:string):Promise<Supply>{
  const {sql,distributor}=developmentConnection();
  const [result]=await sql`
    WITH layers AS (
      SELECT l.*, b.lot_number,b.unbatched,b.held,b.expiry_cutoff,
        m.status='active' AND m.archived_at IS NULL AS active,
        coalesce(l.source_layer_id,l.id) AS origin_id
      FROM distributors d JOIN inventory_cost_layers l ON l.distributor_id=d.id
      JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
      JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
      WHERE d.code=${distributor} AND m.id=${id}::uuid
    ), originals AS (
      SELECT l.id,l.distributor_id,l.quantity_received,l.unit_cost,r.id AS receipt_id,r.reference,r.posted_at,
        coalesce(nullif(r.details->>'vendorName',''),s.name,
          CASE WHEN r.details->>'mode'='opening' THEN 'Opening stock' ELSE 'Unspecified source' END) AS supplier,
        CASE WHEN r.kind='receipt' AND r.details->>'mode'='purchase'
          THEN CASE WHEN nullif(r.details->>'vendorName','') IS NULL THEN 'Registered supplier' ELSE 'Third-party vendor' END
          WHEN r.kind='receipt' AND r.details->>'mode'='opening' THEN 'Opening stock'
          ELSE 'Stock adjustment' END AS source,
        r.kind='receipt' AND r.details->>'mode'='purchase' AS purchase,
        w.name AS warehouse,w.code AS warehouse_code
      FROM layers l
      JOIN inventory_documents r ON (r.distributor_id,r.id)=(l.distributor_id,l.receipt_id)
      JOIN warehouses w ON (w.distributor_id,w.id)=(r.distributor_id,r.warehouse_id)
      LEFT JOIN suppliers s ON s.distributor_id=r.distributor_id AND s.id::text=r.details->>'supplierId'
      WHERE l.source_layer_id IS NULL
    ), returns AS (
      SELECT l.origin_id, sum(-g.quantity_delta) AS units
      FROM layers l JOIN inventory_ledger g ON (g.distributor_id,g.layer_id)=(l.distributor_id,l.id)
      JOIN purchase_returns r ON (r.distributor_id,r.id)=(g.distributor_id,g.document_id)
      GROUP BY l.origin_id
    ), receipts AS (
      SELECT o.receipt_id AS id,o.reference,o.posted_at::text AS date,o.warehouse,o.warehouse_code,o.supplier,o.source,
        o.unit_cost::text AS unit_cost,sum(o.quantity_received)::text AS units,
        coalesce(sum(r.units),0)::text AS returned,sum(o.quantity_received*o.unit_cost)::text AS gross,
        coalesce(sum(r.units*o.unit_cost),0)::text AS credit,
        sum((o.quantity_received-coalesce(r.units,0))*o.unit_cost)::text AS net
      FROM originals o LEFT JOIN returns r ON r.origin_id=o.id
      WHERE o.purchase
      GROUP BY o.receipt_id,o.reference,o.posted_at,o.warehouse,o.warehouse_code,o.supplier,o.source,o.unit_cost
    ), stock AS (
      SELECT l.id,o.receipt_id,o.reference AS receipt_reference,o.source,o.supplier,
        w.id AS warehouse_id,w.name AS warehouse,w.code AS warehouse_code,
        CASE WHEN NOT l.unbatched THEN l.lot_number END AS lot,l.batch_id,
        s.quantity::text,CASE WHEN w.active AND l.active AND NOT l.held AND l.expiry_cutoff>now()
          THEN s.quantity ELSE 0 END::text AS saleable,
        CASE WHEN l.cost_known THEN l.unit_cost::text END AS unit_cost,
        CASE WHEN l.cost_known THEN (s.quantity*l.unit_cost)::text END AS value
      FROM layers l JOIN originals o ON o.id=l.origin_id
      JOIN inventory_layer_balances s ON (s.distributor_id,s.layer_id)=(l.distributor_id,l.id)
      JOIN warehouses w ON (w.distributor_id,w.id)=(s.distributor_id,s.warehouse_id)
      WHERE s.quantity>0
    ), legacy AS (
      SELECT coalesce(sum(s.available_quantity),0)::text AS quantity
      FROM medicine_warehouse_stock s JOIN distributors d ON d.id=s.distributor_id
      WHERE d.code=${distributor} AND s.medicine_id=${id}::uuid
    )
    SELECT
      (SELECT coalesce(jsonb_agg(r ORDER BY r.date DESC,r.reference,r.unit_cost::numeric),'[]') FROM receipts r) AS receipts,
      (SELECT coalesce(jsonb_agg(s ORDER BY s.warehouse_code,s.receipt_reference,s.lot,s.id),'[]') FROM stock s) AS stock,
      (SELECT coalesce(sum(units::numeric),0)::text FROM receipts) AS purchased,
      (SELECT coalesce(sum(returned::numeric),0)::text FROM receipts) AS returned,
      (SELECT coalesce(sum(gross::numeric),0)::text FROM receipts) AS gross,
      (SELECT coalesce(sum(credit::numeric),0)::text FROM receipts) AS credit,
      (SELECT coalesce(sum(net::numeric),0)::text FROM receipts) AS net,
      (SELECT coalesce(sum(quantity::numeric),0)::text FROM stock) AS on_hand,
      (SELECT coalesce(sum(saleable::numeric),0)::text FROM stock) AS saleable,
      (SELECT CASE WHEN count(*) FILTER (WHERE value IS NULL)=0 THEN coalesce(sum(value::numeric),0)::text END FROM stock) AS on_hand_cost,
      (SELECT CASE WHEN count(*) FILTER (WHERE value IS NULL AND saleable::numeric>0)=0
        THEN coalesce(sum(saleable::numeric*unit_cost::numeric),0)::text END FROM stock) AS saleable_cost,
      (SELECT coalesce(sum(quantity::numeric) FILTER (WHERE value IS NULL),0)::text FROM stock) AS unknown_quantity,
      (SELECT quantity FROM legacy) AS legacy_quantity
  `;
  return result as Supply;
}
