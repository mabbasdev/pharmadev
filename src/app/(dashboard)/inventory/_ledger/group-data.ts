import "server-only";
import { readCatalog } from "@/lib/inventory/catalog";
import { developmentConnection } from "@/lib/db/development";

export async function readGroupMedicines(includeArchived=false) {
  const {medicines}=await readCatalog(undefined,includeArchived);
  return medicines.map(m=>({id:m.id,name:m.name+" · "+m.sku,unit:m.base_unit,price:m.purchase_price,available:m.available_quantity ?? 0}));
}

export async function nextMedicineListNumber() {
  const { sql, distributor } = developmentConnection();
  const [row] = await sql`
    SELECT (coalesce(max(substring(upper(t.group_code) FROM '^LOT-([0-9]{1,12})-')::bigint), 0) + 1)::text AS next
    FROM inventory_order_templates t JOIN distributors d ON d.id=t.distributor_id
    WHERE d.code=${distributor} AND t.kind='group' AND t.group_code ~* '^LOT-[0-9]{1,12}-[0-9]{2}:[0-9]{4}$'
  `;
  return row.next as string;
}
