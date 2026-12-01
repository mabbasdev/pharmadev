"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { catalogConnection, catalogEnabled } from "@/lib/inventory/catalog";

const money = z.string().trim().regex(/^\d{1,10}(\.\d{1,4})?$/, "Enter a valid nonnegative price with up to four decimal places.");
const medicineInput = z.object({
  id: z.union([z.uuid(), z.literal("")]),
  name: z.string().trim().min(1).max(160),
  genericName: z.string().trim().min(1).max(160),
  formula: z.string().trim().max(500),
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/),
  barcode: z.string().trim().regex(/^\d{0,32}$/),
  categoryId: z.uuid(),
  brandId: z.uuid(),
  unitId: z.uuid(),
  sellingPrice: money,
  status: z.enum(["active", "inactive"]),
  requiresPrescription: z.enum(["yes", "no"]),
});
const costInput = z.object({
  medicineId: z.uuid(),
  supplierId: z.uuid(),
  amount: money,
  updateReference: z.literal("on").optional(),
});

function databaseError(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  if (code === "23505") return "This SKU or barcode is already in use.";
  if (code === "23503") return "A selected category, brand, unit or supplier is unavailable.";
  return "Could not save to the catalog. Check your development database configuration.";
}

export async function saveMedicine(form: FormData) {
  if (!catalogEnabled()) return "The development catalog is disabled.";
  const result = medicineInput.safeParse(Object.fromEntries(form));
  if (!result.success) return "Check the required fields, SKU, barcode and selling price.";
  const m = result.data;
  try {
    const { sql, distributor } = catalogConnection();
    const rows = m.id
      ? await sql`
          UPDATE medicines m SET sku = ${m.sku}, name = ${m.name}, generic_name = ${m.genericName},
            formula = ${m.formula || null}, barcode = ${m.barcode || null}, category_id = ${m.categoryId},
            brand_id = ${m.brandId}, base_unit_id = ${m.unitId}, selling_price = ${m.sellingPrice},
            status = ${m.status}, requires_prescription = ${m.requiresPrescription === "yes"}, updated_at = now()
          FROM distributors d WHERE m.id = ${m.id} AND d.id = m.distributor_id AND d.code = ${distributor}
          RETURNING m.id
        `
      : await sql`
          INSERT INTO medicines (distributor_id, sku, name, generic_name, formula, barcode, category_id,
                                 brand_id, base_unit_id, selling_price, status, requires_prescription)
          SELECT d.id, ${m.sku}, ${m.name}, ${m.genericName}, ${m.formula || null}, ${m.barcode || null},
                 ${m.categoryId}, ${m.brandId}, ${m.unitId}, ${m.sellingPrice}, ${m.status},
                 ${m.requiresPrescription === "yes"}
          FROM distributors d WHERE d.code = ${distributor}
          RETURNING id
        `;
    if (!rows.length) return "The distributor or medicine could not be found.";
    revalidatePath("/inventory/medicines");
    return null;
  } catch (error) {
    return databaseError(error);
  }
}

export async function recordPurchaseCost(form: FormData) {
  if (!catalogEnabled()) return "The development catalog is disabled.";
  const result = costInput.safeParse(Object.fromEntries(form));
  if (!result.success) return "Select a supplier and enter a valid unit cost.";
  const { medicineId, supplierId, amount, updateReference } = result.data;

  try {
    const { sql, distributor } = catalogConnection();
    const rows = await sql`
      INSERT INTO medicine_purchase_costs (distributor_id, medicine_id, supplier_id, amount, updates_reference)
      SELECT m.distributor_id, m.id, ${supplierId}, ${amount}, ${updateReference === "on"}
      FROM medicines m JOIN distributors d ON d.id = m.distributor_id
      WHERE d.code = ${distributor} AND m.id = ${medicineId}
      RETURNING id
    `;
    if (!rows.length) return "This medicine could not be found.";
    revalidatePath("/inventory/medicines");
    return null;
  } catch (error) {
    return databaseError(error);
  }
}
