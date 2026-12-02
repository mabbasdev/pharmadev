import "server-only";

import { developmentConnection } from "@/lib/db/development";

export async function readWarehouseStock(countable = false) {
  const { sql, distributor } = developmentConnection();
  const [warehouses, quantities] = await sql.transaction([
    sql`SELECT w.id, w.name FROM warehouses w JOIN distributors d ON d.id = w.distributor_id
        WHERE d.code = ${distributor} AND w.active ORDER BY w.name, w.id`,
    sql`SELECT s.medicine_id, s.warehouse_id, s.quantity::float8 AS quantity
        FROM (SELECT * FROM inventory_saleable_stock WHERE NOT ${countable} UNION ALL SELECT * FROM inventory_countable_stock WHERE ${countable}) s JOIN distributors d ON d.id = s.distributor_id
        JOIN medicines m ON m.id = s.medicine_id AND m.distributor_id = s.distributor_id
        WHERE d.code = ${distributor} AND m.archived_at IS NULL`,
  ]);

  return {
    warehouses: warehouses as { id: string; name: string }[],
    quantities: quantities as { medicine_id: string; warehouse_id: string; quantity: number }[],
  };
}
