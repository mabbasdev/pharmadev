import "server-only";

import { developmentConnection, workspaceConfigured } from "@/lib/db/development";
import { featureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";
import type { CatalogLookup, CatalogMedicine, MedicineImage } from "./catalog-types";

export async function readCatalog(id?: string, includeArchived = false) {
  const { sql, distributor } = developmentConnection();
  const { policies } = await readFeatureSettings();
  const includeImages = featureState("medicine_images", policies) === "available";
  const [distributors, rows, options] = await sql.transaction([
    sql`SELECT currency FROM distributors WHERE code = ${distributor}`,
    sql`
      SELECT c.id, c.sku, c.name, c.generic_name, c.formula, c.barcode, c.category_id, c.brand_id,
             c.base_unit_id, c.category, c.brand, c.base_unit, c.requires_prescription, c.status,
             c.selling_price, m.warranty_price::text, c.purchase_price, c.old_purchase_price, c.latest_purchase_price,
             c.latest_supplier,m.preferred_supplier_id,preferred.name AS preferred_supplier,c.currency, images.urls[1] AS primary_image, array_to_json(images.urls)::text AS image_urls,
             CASE WHEN stock.available_quantity IS NOT NULL THEN stock.available_quantity
                  WHEN legacy.unallocated_quantity IS NOT NULL OR EXISTS (SELECT 1 FROM inventory_batches b WHERE b.distributor_id=m.distributor_id AND b.medicine_id=m.id)
                  THEN 0::float8 END AS available_quantity, legacy.unallocated_quantity, m.low_stock_threshold, m.medicine_type_code, t.name AS medicine_type,
             expiry.nearest_expiry, m.created_at::text, m.updated_at::text, m.archived_at::text
      FROM medicine_catalog c
      JOIN distributors d ON d.id = c.distributor_id
      JOIN medicines m ON m.distributor_id = c.distributor_id AND m.id = c.id
      LEFT JOIN suppliers preferred ON (preferred.distributor_id,preferred.id)=(m.distributor_id,m.preferred_supplier_id)
      LEFT JOIN medicine_types t ON t.code = m.medicine_type_code
      LEFT JOIN LATERAL (
        SELECT array_agg(i.url ORDER BY i.slot) AS urls FROM medicine_images i
        WHERE ${includeImages} AND i.distributor_id = c.distributor_id AND i.medicine_id = c.id
      ) images ON true
      LEFT JOIN LATERAL (
        SELECT sum(s.quantity)::float8 AS available_quantity
        FROM inventory_saleable_stock s WHERE s.distributor_id = m.distributor_id AND s.medicine_id = m.id
      ) stock ON true
      LEFT JOIN LATERAL (
        SELECT sum(s.available_quantity)::float8 AS unallocated_quantity
        FROM medicine_warehouse_stock s WHERE s.distributor_id = m.distributor_id AND s.medicine_id = m.id
      ) legacy ON true
      LEFT JOIN LATERAL (
        SELECT min(b.expiry_cutoff)::text AS nearest_expiry FROM inventory_batches b
        JOIN inventory_cost_layers l ON (l.distributor_id,l.batch_id)=(b.distributor_id,b.id)
        JOIN inventory_layer_balances s ON (s.distributor_id,s.layer_id)=(l.distributor_id,l.id)
        JOIN warehouses w ON (w.distributor_id,w.id)=(s.distributor_id,s.warehouse_id)
        WHERE b.distributor_id=m.distributor_id AND b.medicine_id=m.id AND NOT b.unbatched
          AND NOT b.held AND b.expiry_cutoff>now() AND s.quantity>0 AND w.active AND m.status='active'
      ) expiry ON true
      WHERE d.code = ${distributor} AND (${includeArchived}::boolean OR m.archived_at IS NULL)
        AND (${id ?? null}::uuid IS NULL OR c.id = ${id ?? null}::uuid)
      ORDER BY c.name, c.sku
    `,
    sql`
      WITH tenant AS (SELECT id FROM distributors WHERE code = ${distributor})
      SELECT 'category' AS kind, id::text AS id, name FROM medicine_categories WHERE distributor_id = (SELECT id FROM tenant)
      UNION ALL SELECT 'unit', id::text, name FROM medicine_units WHERE distributor_id = (SELECT id FROM tenant)
      UNION ALL SELECT 'supplier', id::text, name FROM suppliers WHERE distributor_id = (SELECT id FROM tenant)
      UNION ALL SELECT 'type', code, name FROM medicine_types
      ORDER BY name
    `,
  ]);

  if (!distributors.length) throw new Error("The development distributor was not found.");
  return { medicines: rows as CatalogMedicine[], options: options as CatalogLookup[], currency: distributors[0].currency as string };
}

export async function readMedicineImages(id: string, includeArchived = false) {
  const { sql, distributor } = developmentConnection();
  return await sql`
    SELECT i.slot, i.url FROM medicine_images i
    JOIN distributors d ON d.id = i.distributor_id
    JOIN medicines m ON m.distributor_id = i.distributor_id AND m.id = i.medicine_id
    WHERE d.code = ${distributor} AND i.medicine_id = ${id} AND (${includeArchived}::boolean OR m.archived_at IS NULL)
    ORDER BY i.slot
  ` as MedicineImage[];
}

export async function readMedicineHistory(id: string) {
  const { sql, distributor } = developmentConnection();
  const [events, costs] = await sql.transaction([
    sql`SELECT e.event_type, e.recorded_at::text, e.snapshot::text
        FROM medicine_catalog_events e JOIN distributors d ON d.id = e.distributor_id
        WHERE d.code = ${distributor} AND e.medicine_id = ${id}
        ORDER BY e.id DESC`,
    sql`SELECT s.name AS supplier, p.amount::text, p.updates_reference, p.recorded_at::text
        FROM medicine_purchase_costs p JOIN distributors d ON d.id = p.distributor_id
        JOIN suppliers s ON s.distributor_id = p.distributor_id AND s.id = p.supplier_id
        WHERE d.code = ${distributor} AND p.medicine_id = ${id}
        ORDER BY p.id DESC`,
  ]);
  return {
    events: events as { event_type: string; recorded_at: string; snapshot: string }[],
    costs: costs as { supplier: string; amount: string; updates_reference: boolean; recorded_at: string }[],
  };
}

export async function readCurrentMedicines() {
  if (!workspaceConfigured()) return [];
  const { medicines } = await readCatalog();
  return medicines;
}
