import "server-only";

import { neon } from "@neondatabase/serverless";
import type { CatalogLookup, CatalogMedicine } from "./catalog-types";

export function catalogEnabled() {
  return process.env.NODE_ENV === "development" && process.env.PHARMADEV_DEV_INVENTORY === "true";
}

export function catalogConnection() {
  if (!catalogEnabled()) throw new Error("Development catalog is disabled.");

  const url = process.env.DATABASE_URL;
  const distributor = process.env.PHARMADEV_DEV_DISTRIBUTOR;
  if (!url || !distributor) throw new Error("Database URL or distributor is missing.");

  return { sql: neon(url), distributor };
}

export async function readCatalog() {
  const { sql, distributor } = catalogConnection();
  const [distributors, rows, options] = await sql.transaction([
    sql`SELECT currency FROM distributors WHERE code = ${distributor}`,
    sql`
      SELECT c.id, c.sku, c.name, c.generic_name, c.formula, c.barcode, c.category_id, c.brand_id,
             c.base_unit_id, c.category, c.brand, c.base_unit, c.requires_prescription, c.status,
             c.selling_price, c.purchase_price, c.old_purchase_price, c.latest_purchase_price,
             c.latest_supplier, c.currency
      FROM medicine_catalog c JOIN distributors d ON d.id = c.distributor_id
      WHERE d.code = ${distributor} ORDER BY c.name, c.sku
    `,
    sql`
      WITH tenant AS (SELECT id FROM distributors WHERE code = ${distributor})
      SELECT 'category' AS kind, id, name FROM medicine_categories WHERE distributor_id = (SELECT id FROM tenant)
      UNION ALL SELECT 'brand', id, name FROM medicine_brands WHERE distributor_id = (SELECT id FROM tenant)
      UNION ALL SELECT 'unit', id, name FROM medicine_units WHERE distributor_id = (SELECT id FROM tenant)
      UNION ALL SELECT 'supplier', id, name FROM suppliers WHERE distributor_id = (SELECT id FROM tenant)
      ORDER BY name
    `,
  ]);

  if (!distributors.length) throw new Error("The development distributor was not found.");
  return { medicines: rows as CatalogMedicine[], options: options as CatalogLookup[], currency: distributors[0].currency as string };
}
