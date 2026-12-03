import "server-only";

import { developmentConnection } from "@/lib/db/development";

export async function readWarehouseStock(countable = false) {
  const { sql, distributor } = developmentConnection();
  const [warehouses, quantities, expiries, saleable] = await sql.transaction([
    sql`SELECT w.id, w.name,w.code FROM warehouses w JOIN distributors d ON d.id = w.distributor_id
        WHERE d.code = ${distributor} AND w.active ORDER BY w.name, w.id`,
    sql`SELECT s.medicine_id, s.warehouse_id, s.quantity::float8 AS quantity
        FROM (SELECT * FROM inventory_saleable_stock WHERE NOT ${countable} UNION ALL SELECT * FROM inventory_countable_stock WHERE ${countable}) s JOIN distributors d ON d.id = s.distributor_id
        JOIN medicines m ON m.id = s.medicine_id AND m.distributor_id = s.distributor_id
        WHERE d.code = ${distributor} AND m.archived_at IS NULL`,
    sql`SELECT b.medicine_id,s.warehouse_id,min(b.expiry_cutoff)::text AS nearest_expiry
      FROM inventory_batches b JOIN distributors d ON d.id=b.distributor_id
      JOIN inventory_cost_layers l ON (l.distributor_id,l.batch_id)=(b.distributor_id,b.id)
      JOIN inventory_layer_balances s ON (s.distributor_id,s.layer_id)=(l.distributor_id,l.id)
      JOIN warehouses w ON (w.distributor_id,w.id)=(s.distributor_id,s.warehouse_id)
      JOIN medicines m ON (m.distributor_id,m.id)=(b.distributor_id,b.medicine_id)
      WHERE ${countable} AND d.code=${distributor} AND NOT b.unbatched AND NOT b.held AND b.expiry_cutoff>now()
        AND s.quantity>0 AND w.active AND m.status='active' GROUP BY b.medicine_id,s.warehouse_id`,
    sql`SELECT s.medicine_id,s.warehouse_id,s.quantity::float8 AS quantity FROM inventory_saleable_stock s
      JOIN distributors d ON d.id=s.distributor_id WHERE ${countable} AND d.code=${distributor}`,
  ]);

  return {
    warehouses: warehouses as { id: string; name: string; code:string }[],
    expiries: expiries as {medicine_id:string;warehouse_id:string;nearest_expiry:string}[],
    saleable: saleable as {medicine_id:string;warehouse_id:string;quantity:number}[],
    quantities: quantities as { medicine_id: string; warehouse_id: string; quantity: number }[],
  };
}
